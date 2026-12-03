import {
  Alert,
  Anchor,
  Button,
  Checkbox,
  Group,
  Radio,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core'
import { useState, type CSSProperties, type DragEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { saveBatch, scoreCsv, type CohortResult } from '../api/cohort'
import type { Tier } from '../api/scoring'
import { AgeBand, AgeBandLabel } from '../components/AgeBand'
import classes from './CohortIntakePage.module.css'

type Mode = 'replay' | 'csv' | 'single'

const MODES: { value: Mode; title: string; body: string; foot: string }[] = [
  {
    value: 'csv',
    title: 'Upload a CSV',
    body: 'Upload a file of patients and get back a list ranked from highest to lowest risk.',
    foot: 'One row per patient · same fields as the form',
  },
  {
    value: 'single',
    title: 'Enter one patient',
    body: 'Fill in the model’s input features by hand for a single patient at the bedside.',
    foot: 'Ad-hoc scoring · makes the model inspectable',
  },
]

const MAX_BYTES = 10 * 1024 * 1024 // same limit as api/cohort.py

// optional identity columns (kept with the record, never sent to the model), then the 16 model
// fields with the same names and values as PatientIn in api/scoring.py
const TEMPLATE_COLUMNS = [
  'patient_name', 'mrn', 'encounter_id', 'unit_bed',
  'age_band', 'gender', 'admission_type', 'time_in_hospital', 'disposition_group', 'number_inpatient',
  'number_emergency', 'number_outpatient', 'diag_1_group', 'diag_2_group', 'number_diagnoses',
  'num_lab_procedures', 'num_procedures', 'num_medications', 'A1Cresult', 'change',
]
const TEMPLATE_ROWS = [
  ['Example Patient A', 'MRN-0000001', 'ENC-1001', '4B-12', '[70-80)', 'Female', 'Emergency', 7, 'Home', 3, 2, 4,
    'Circulatory', 'Diabetes', 9, 48, 2, 18, 'None', 'No'],
  ['Example Patient B', 'MRN-0000002', 'ENC-1002', '4B-14', '[50-60)', 'Male', 'Elective', 2, 'Home', 0, 0, 1,
    'Musculoskeletal', 'Diabetes', 5, 30, 1, 10, 'Norm', 'No'],
  ['Example Patient C', 'MRN-0000003', 'ENC-1003', '4B-15', '[80-90)', 'Female', 'Urgent', 9, 'Care facility', 2, 1,
    0, 'Respiratory', 'Circulatory', 9, 60, 0, 22, '>8', 'Ch'],
]

const csvCell = (v: string | number | null) => {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function downloadCsv(filename: string, rows: (string | number | null)[][]) {
  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\n') + '\n'
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  // Firefox only downloads from a link that is in the page, and revoking the URL in the same
  // tick can cancel the download in Safari, so attach it and clean up afterwards
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const downloadTemplate = () => downloadCsv('patients_template.csv', [TEMPLATE_COLUMNS, ...TEMPLATE_ROWS])

const DownloadIcon = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
  </svg>
)

const TIER_LABEL: Record<Tier, string> = { high: 'High', medium: 'Medium', low: 'Low' }
const TIER_COLOR: Record<Tier, string> = { high: 'var(--risk-high)', medium: 'var(--risk-medium)', low: 'var(--risk-low)' }

export function CohortIntakePage() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<Exclude<Mode, 'single'>>('csv')

  // single-patient entry has its own page
  function handleModeChange(value: string) {
    if (value === 'single') navigate('/score')
    else setMode(value as Exclude<Mode, 'single'>)
  }

  return (
    <Stack gap="lg" className={classes.page}>
      <div>
        <Title order={1} fz={30} fw={800} lts={-0.5}>
          Where the records come from
        </Title>
        <Text size="sm" c="gray.7" mt={4}>
          Choose how to bring in patients. All three ways use the same model.
        </Text>
      </div>

      <div>
        <Text size="xs" fw={500} c="gray.7" tt="uppercase" lts={0.5} mb={8}>
          Input mode
        </Text>
        <Radio.Group value={mode} onChange={handleModeChange}>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
            {MODES.map((m) => (
              <Radio.Card key={m.value} value={m.value} className={classes.modeCard}>
                <Group gap={12} wrap="nowrap" align="center">
                  <Radio.Indicator color="var(--accent)" />
                  <Text fw={700}>{m.title}</Text>
                </Group>
                <Text size="sm" c="gray.8" mt={8}>
                  {m.body}
                </Text>
                <Text size="xs" c="gray.6" mt={12}>
                  {m.foot}
                </Text>
                {m.value === 'single' && (
                  <Anchor component="span" size="xs" fw={600} c="var(--accent)" display="block" mt={10}>
                    See the form →
                  </Anchor>
                )}
              </Radio.Card>
            ))}
          </SimpleGrid>
        </Radio.Group>
      </div>

      {mode === 'csv' && <CsvUpload />}
    </Stack>
  )
}

function PanelHeading({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <Text fw={700} size="lg">
        {title}
      </Text>
      <Text size="sm" c="gray.7">
        {body}
      </Text>
    </div>
  )
}

function CsvUpload() {
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [scoring, setScoring] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<CohortResult | null>(null)

  function choose(f: File | null) {
    setFile(f)
    setResult(null)
    setError(null)
    if (f && f.size > MAX_BYTES) setError(`${f.name} is ${(f.size / 1024 / 1024).toFixed(1)} MB; the limit is 10 MB.`)
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault()
    setDragging(false)
    choose(e.dataTransfer.files[0] ?? null)
  }

  async function handleScore() {
    if (!file) return
    setScoring(true)
    setError(null)
    setResult(null)
    try {
      setResult(await scoreCsv(await file.text()))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setScoring(false)
    }
  }

  return (
    <>
      <Stack className={classes.panel} gap="lg">
        <PanelHeading
          title="Upload a CSV"
          body="Each row is one patient, with the same fields as the Score one patient form. Rows with a missing or invalid value come back with a reason instead of being skipped."
        />
        <label
          className={classes.dropzone}
          data-dragging={dragging || undefined}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          <input
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(e) => {
              choose(e.target.files?.[0] ?? null)
              e.target.value = '' // lets the same file be chosen again after editing it
            }}
          />
          <Text fw={600} size="sm">
            {file ? file.name : 'Drop a CSV here or click to browse'}
          </Text>
          <Text size="xs" c="gray.6">
            {file ? `${(file.size / 1024).toFixed(1)} KB · click to choose another file` : 'One row per patient · up to 10 MB'}
          </Text>
        </label>
        <Button
          variant="light"
          color="brand"
          radius="xl"
          style={{ alignSelf: 'flex-start' }}
          leftSection={<DownloadIcon />}
          onClick={downloadTemplate}
        >
          Download a template with example rows
        </Button>
        <div className={classes.note}>
          <strong>Columns.</strong> The 16 model fields are required, with the same names as the template.{' '}
          <code>patient_name</code>, <code>mrn</code>, <code>encounter_id</code> and <code>unit_bed</code> are
          optional; they are kept with the record but never sent to the model. Header and value case don’t matter, and
          age bands can be written as <code>70-80</code>.
        </div>
        <div className={classes.note}>
          <strong>No outcomes in an uploaded file.</strong> The list is ranked by predicted risk only; there is nothing to
          check it against until patients actually return.
        </div>
        {error && (
          <Alert variant="light" color="red" title="Could not score this file">
            {error}
          </Alert>
        )}
        <Group gap="md">
          <Button size="md" radius="md" disabled={!file || !!error} loading={scoring} onClick={handleScore}>
            Score file
          </Button>
          <Text size="xs" c="gray.6">
            {file ? 'Scoring doesn’t save anything; you choose what to save afterwards.' : 'Choose a CSV first.'}
          </Text>
        </Group>
      </Stack>

      {result && <CsvResults key={file?.name} result={result} fileName={file?.name ?? 'patients.csv'} />}
    </>
  )
}

const PREVIEW_ROWS = 100

function CsvResults({ result, fileName }: { result: CohortResult; fileName: string }) {
  const [showAll, setShowAll] = useState(false)
  const [addToQueue, setAddToQueue] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saved, setSaved] = useState<{ saved: number; in_queue: boolean } | null>(null)
  const rows = showAll ? result.rows : result.rows.slice(0, PREVIEW_ROWS)
  const n = result.rows.length

  async function handleSave() {
    setSaving(true)
    setSaveError(null)
    try {
      setSaved(await saveBatch(result.rows, addToQueue))
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  function exportRanked() {
    downloadCsv(fileName.replace(/\.csv$/i, '') + '_ranked.csv', [
      ['rank', 'line', 'patient_name', 'mrn', 'encounter_id', 'age_band', 'primary_dx_group', 'risk', 'tier', 'recommended_action'],
      ...result.rows.map((r, i) => [i + 1, r.line, r.identity.patient_name, r.identity.mrn, r.identity.encounter_ref,
        r.features.age_band, r.features.diag_1_group, r.probability.toFixed(2), r.tier, r.action]),
    ])
  }

  return (
    <Stack gap="md">
      <div>
        <Title order={2} fz={22} fw={800}>
          Ranked results
        </Title>
        <Text size="sm" c="gray.7">
          {fileName}: scored {n} of {result.total_rows} patient{result.total_rows === 1 ? '' : 's'}, highest risk
          first.
        </Text>
      </div>

      <SimpleGrid cols={{ base: 2, md: 4 }} spacing="md">
        {(['high', 'medium', 'low'] as Tier[]).map((t) => (
          <div key={t} className={classes.stat} style={{ '--tier': TIER_COLOR[t] } as CSSProperties}>
            <Text size="sm" className={classes.statLabel}>
              <span className={classes.dot} />
              {TIER_LABEL[t]} risk
            </Text>
            <div className={classes.statValue}>{result.counts[t]}</div>
          </div>
        ))}
        <div className={classes.stat}>
          <Text size="sm" className={classes.statLabel}>
            Expected readmissions
          </Text>
          <div className={classes.statValue}>{result.expected_readmissions.toFixed(1)}</div>
        </div>
      </SimpleGrid>

      {result.errors.length > 0 && (
        <Alert
          variant="light"
          color="yellow"
          title={`${result.errors.length} row${result.errors.length === 1 ? '' : 's'} could not be scored`}
        >
          <Text size="sm" mb="xs">
            Fix these lines in the file and upload it again. Line numbers count the header as line 1.
          </Text>
          <Stack gap={4}>
            {result.errors.slice(0, 50).map((e) => (
              <Text key={e.line} size="sm">
                <strong>Line {e.line}:</strong> {e.reasons.join('; ')}
              </Text>
            ))}
            {result.errors.length > 50 && (
              <Text size="sm" c="gray.7">
                …and {result.errors.length - 50} more.
              </Text>
            )}
          </Stack>
        </Alert>
      )}
      {result.ignored_columns.length > 0 && (
        <Text size="xs" c="gray.7">
          Ignored column{result.ignored_columns.length === 1 ? '' : 's'} not used by the model:{' '}
          {result.ignored_columns.join(', ')}.
        </Text>
      )}

      {n > 0 && (
        <>
          <div className={classes.tableWrap}>
            <Table.ScrollContainer minWidth={900}>
              <Table verticalSpacing="sm" horizontalSpacing="md" className={classes.table}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th ta="right">#</Table.Th>
                    <Table.Th>Patient</Table.Th>
                    <Table.Th>Encounter</Table.Th>
                    <Table.Th>
                      <AgeBandLabel />
                    </Table.Th>
                    <Table.Th>Primary dx group</Table.Th>
                    <Table.Th>Risk</Table.Th>
                    <Table.Th>Recommended action</Table.Th>
                    <Table.Th ta="right">Line</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {rows.map((r, i) => (
                    <Table.Tr key={r.line} style={{ '--tier': TIER_COLOR[r.tier] } as CSSProperties}>
                      <Table.Td ta="right">{i + 1}</Table.Td>
                      <Table.Td>
                        {r.identity.patient_name ?? (
                          <Text span size="sm" c="gray.6" fs="italic">
                            Not given
                          </Text>
                        )}
                        {r.identity.mrn && (
                          <Text size="xs" c="gray.7">
                            {r.identity.mrn}
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td>{r.identity.encounter_ref ?? '—'}</Table.Td>
                      <Table.Td>
                        <AgeBand band={r.features.age_band} />
                      </Table.Td>
                      <Table.Td>{r.features.diag_1_group}</Table.Td>
                      <Table.Td>
                        <Group gap={8} wrap="nowrap">
                          <span className={classes.prob}>{r.probability.toFixed(2)}</span>
                          <span className={classes.badge}>{TIER_LABEL[r.tier]}</span>
                        </Group>
                      </Table.Td>
                      <Table.Td>{r.action}</Table.Td>
                      <Table.Td ta="right">{r.line}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </div>
          {n > PREVIEW_ROWS && (
            <Anchor component="button" type="button" size="sm" c="brand.7" fw={600} onClick={() => setShowAll(!showAll)}>
              {showAll ? `Show the top ${PREVIEW_ROWS} only` : `Show all ${n} patients`}
            </Anchor>
          )}

          <div className={classes.saveBar}>
            {saved ? (
              <Alert variant="light" color="brand" title={`Saved ${saved.saved} patient${saved.saved === 1 ? '' : 's'}`} w="100%">
                They’re in the dataset with the 30-day outcome left open
                {saved.in_queue ? ' and ranked on the discharge queue' : ''}.{' '}
                <Anchor component={Link} to="/patients" c="brand.8" fw={600}>
                  Open Patients
                </Anchor>
                {saved.in_queue && (
                  <>
                    {' · '}
                    <Anchor component={Link} to="/queue" c="brand.8" fw={600}>
                      Open Discharge queue
                    </Anchor>
                  </>
                )}
              </Alert>
            ) : (
              <>
                <div>
                  <Text fw={700}>Save these {n} patients?</Text>
                  <Text size="sm" c="gray.7">
                    Adds them to the dataset (Patients tab) with the outcome left open. The server re-scores every row
                    when saving.
                  </Text>
                  <Checkbox
                    mt="sm"
                    label="Also add them to the discharge queue"
                    checked={addToQueue}
                    onChange={(e) => setAddToQueue(e.currentTarget.checked)}
                  />
                  {saveError && (
                    <Alert variant="light" color="red" mt="sm" p="xs">
                      {saveError}
                    </Alert>
                  )}
                </div>
                <Group gap="sm">
                  <Button variant="default" onClick={exportRanked}>
                    Download ranked list
                  </Button>
                  <Button loading={saving} onClick={handleSave}>
                    Save {n} patient{n === 1 ? '' : 's'}
                  </Button>
                </Group>
              </>
            )}
          </div>
        </>
      )}
    </Stack>
  )
}
