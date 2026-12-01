### CSV upload: POST /cohort/score (parse, validate, score) and POST /records/batch (save).
import csv
import io
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import text

from api.db import ENGINE
from api.main import app
from tests.test_records import FEATURES

client = TestClient(app)

COLS = list(FEATURES)
GOOD = ",".join(str(FEATURES[c]) for c in COLS)


def score(csv_text):
    return client.post("/cohort/score", json={"csv": csv_text})


def test_valid_rows_are_scored_like_predict_and_ranked():
    low = {**FEATURES, "number_inpatient": 0, "number_emergency": 0}
    csv_text = "\n".join([
        "patient_name," + ",".join(COLS),
        '"Doe, Jane",' + GOOD,
        "," + ",".join(str(low[c]) for c in COLS),
    ]) + "\n"
    body = score(csv_text).json()
    assert body["total_rows"] == 2 and not body["errors"]
    probs = [r["probability"] for r in body["rows"]]
    assert probs == sorted(probs, reverse=True)
    top = body["rows"][0]
    assert top["identity"]["patient_name"] == "Doe, Jane" and top["line"] == 2
    expected = client.post("/predict", json=FEATURES).json()["probability"]
    assert round(top["probability"], 2) == expected
    assert sum(body["counts"].values()) == 2


def test_forgiving_headers_and_values():
    hdr = ",".join("SEX" if c == "gender" else "Age" if c == "age_band" else c for c in COLS)
    vals = {**FEATURES, "gender": "female", "age_band": "70-80", "change": "yes", "disposition_group": "home, no services",
            "time_in_hospital": "7.0"}
    buf = io.StringIO()
    csv.writer(buf).writerow([vals[c] for c in COLS])   # quotes "home, no services"
    body = score(hdr + "\n" + buf.getvalue()).json()
    assert not body["errors"], body["errors"]
    f = body["rows"][0]["features"]
    assert (f["gender"], f["age_band"], f["change"], f["disposition_group"], f["time_in_hospital"]) == \
        ("Female", "[70-80)", "Ch", "Home", 7)


def test_invalid_rows_come_back_with_line_and_reason():
    bad_gender = ",".join("Unknown" if c == "gender" else str(FEATURES[c]) for c in COLS)
    missing_los = ",".join("" if c == "time_in_hospital" else str(FEATURES[c]) for c in COLS)
    body = score("\n".join([",".join(COLS) + ",extra", GOOD, "", bad_gender, missing_los]) + "\n").json()
    assert body["total_rows"] == 3 and len(body["rows"]) == 1
    errs = {e["line"]: e["reasons"] for e in body["errors"]}
    assert set(errs) == {4, 5}                      # blank line 3 is skipped, not an error
    assert any(r.startswith("gender:") for r in errs[4])
    assert errs[5] == ["time_in_hospital: missing"]
    assert body["ignored_columns"] == ["extra"]


def test_missing_columns_is_a_clear_error():
    r = score("age_band,gender\n[70-80),Female\n")
    assert r.status_code == 422
    assert "missing required column" in r.json()["detail"]


def test_batch_save_needs_login_and_saves_all():
    rec = {"identity": {"patient_name": "Batch, Test"}, "features": FEATURES}
    assert client.post("/records/batch", json={"records": [rec]}).status_code == 401
    with TestClient(app) as c:
        email = f"test-{uuid.uuid4().hex[:8]}@example.com"
        c.post("/auth/register", json={"fullName": "Batch Test", "email": email, "password": "Test@1234567"})
        token = c.post("/auth/login", json={"email": email, "password": "Test@1234567"}).json()["access_token"]
        h = {"Authorization": f"Bearer {token}"}
        try:
            r = c.post("/records/batch", headers=h, json={"records": [rec, rec], "add_to_queue": True})
            assert r.status_code == 201 and r.json()["saved"] == 2
            for i in r.json()["ids"]:
                d = c.get(f"/records/{i}", headers=h).json()
                assert d["in_queue"] is True and d["patient_name"] == "Batch, Test"
                # stored score is the server's own, same as /predict
                assert d["saved_probability"] == c.post("/predict", json=FEATURES).json()["probability"]
        finally:
            with ENGINE.begin() as conn:
                conn.execute(text("""DELETE FROM scored_records WHERE user_id =
                                     (SELECT id FROM users WHERE email = :e)"""), {"e": email})
                conn.execute(text("DELETE FROM users WHERE email = :e"), {"e": email})
