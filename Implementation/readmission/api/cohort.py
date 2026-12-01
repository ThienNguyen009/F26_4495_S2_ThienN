### Cohort intake, "Upload a CSV": parse a file of patients, validate every row with the same rules
### as the Score one patient form (PatientIn), score the valid rows in one model call and return them
### ranked from highest to lowest risk. Invalid rows come back with their line number and reasons
### instead of being skipped silently. Nothing is stored here; saving goes through POST /records/batch.
### The browser sends the file's text as JSON, so the hosted API needs no file-upload library.

import csv
import io
import re
from typing import Literal, get_args, get_origin

import pandas as pd
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, ValidationError

from api.queue import score_cohort
from api.records import MAX_BATCH, Identity
from api.scoring import ACTIONS, HIGH_THRESHOLD, MEDIUM_THRESHOLD, PatientIn

router = APIRouter(prefix="/cohort")

MAX_CHARS = 10 * 1024 * 1024   # ~10 MB, matches the page

FEATURES = list(PatientIn.model_fields)
IDENTITY = list(Identity.model_fields)
INT_FIELDS = [f for f, info in PatientIn.model_fields.items() if info.annotation is int]
# allowed values for each Literal field, e.g. gender -> ("Female", "Male")
CHOICES = {f: get_args(info.annotation) for f, info in PatientIn.model_fields.items()
           if get_origin(info.annotation) is Literal}

# header aliases (lower-case) -> canonical column
HEADER_ALIASES = {
    **{f.lower(): f for f in FEATURES + IDENTITY},
    "sex": "gender", "age": "age_band", "a1c": "A1Cresult", "a1c_result": "A1Cresult", "hba1c": "A1Cresult",
    "encounter_id": "encounter_ref", "encounter": "encounter_ref", "name": "patient_name",
    "unit": "unit_bed", "bed": "unit_bed", "los": "time_in_hospital", "disposition": "disposition_group",
}
# value aliases (lower-case) per field, on top of a case-insensitive match to the allowed values
VALUE_ALIASES = {
    "disposition_group": {"home, no services": "Home", "home with no services": "Home",
                          "left against medical advice": "Left AMA", "ama": "Left AMA"},
    "change": {"yes": "Ch", "changed": "Ch", "y": "Ch", "n": "No", "no change": "No"},
    "A1Cresult": {"not measured": "None", "normal": "Norm", "above 7%": ">7", "above 8%": ">8"},
}


class CsvIn(BaseModel):
    csv: str = Field(min_length=1, max_length=MAX_CHARS)


def clean_value(field: str, raw: str):
    v = raw.strip()
    if v == "":
        return None
    if field == "age_band":
        m = re.fullmatch(r"\[?\s*(\d+)\s*[-–]\s*(\d+)\s*[)\]]?", v)
        return f"[{m.group(1)}-{m.group(2)})" if m else v
    if field in INT_FIELDS:
        try:
            f = float(v)
            return int(f) if f.is_integer() else v   # 2.5 days stays invalid
        except ValueError:
            return v
    if field in CHOICES:
        lower = v.lower()
        for choice in CHOICES[field]:
            if choice.lower() == lower:
                return choice
        return VALUE_ALIASES.get(field, {}).get(lower, v)
    return v


def reasons_from(err: ValidationError) -> list[str]:
    out = []
    for e in err.errors():
        field = ".".join(str(p) for p in e["loc"])
        if e["type"] == "missing":
            out.append(f"{field}: missing")
        else:
            got = e.get("input")
            out.append(f"{field}: {e['msg']}" + (f" (got “{got}”)" if got not in (None, "") else ""))
    return out


@router.post("/score")
def score_csv(body: CsvIn):
    reader = csv.reader(io.StringIO(body.csv.lstrip("﻿")))
    try:
        header = next(reader)
    except StopIteration:
        raise HTTPException(422, "The file is empty")

    columns, ignored = {}, []
    for i, h in enumerate(header):
        key = HEADER_ALIASES.get(h.strip().lower())
        if key and key not in columns.values():
            columns[i] = key
        elif h.strip():
            ignored.append(h.strip())
    missing = [f for f in FEATURES if f not in columns.values()]
    if missing:
        raise HTTPException(422, f"The file is missing required column(s): {', '.join(missing)}. "
                                 "Download the template to see the expected columns.")

    valid, errors, total = [], [], 0
    for cells in reader:
        line = reader.line_num
        if not any(c.strip() for c in cells):
            continue   # blank line
        total += 1
        if total > MAX_BATCH:
            raise HTTPException(422, f"The file has more than {MAX_BATCH:,} patients; split it into smaller files.")
        row = {key: (cells[i] if i < len(cells) else "") for i, key in columns.items()}
        features = {f: clean_value(f, row.get(f, "")) for f in FEATURES}
        identity = {f: (row.get(f) or "").strip() or None for f in IDENTITY}
        try:
            p = PatientIn(**{k: v for k, v in features.items() if v is not None})
            ident = Identity(**identity)
        except ValidationError as err:
            errors.append({"line": line, "reasons": reasons_from(err)})
            continue
        valid.append({"line": line, "identity": ident.model_dump(), "features": p.model_dump()})

    if valid:
        scored = score_cohort(pd.DataFrame([v["features"] for v in valid]))   # one model call
        for v, prob, tier in zip(valid, scored["probability"], scored["tier"]):
            v.update(probability=round(float(prob), 3), tier=tier, action=ACTIONS[tier])
        valid.sort(key=lambda v: v["probability"], reverse=True)

    return {
        "total_rows": total,
        "rows": valid,
        "errors": errors,
        "ignored_columns": ignored,
        "counts": {t: sum(v["tier"] == t for v in valid) for t in ACTIONS},
        "expected_readmissions": round(sum(v["probability"] for v in valid), 1),
        "high_threshold": round(HIGH_THRESHOLD, 2),
        "medium_threshold": round(MEDIUM_THRESHOLD, 2),
    }
