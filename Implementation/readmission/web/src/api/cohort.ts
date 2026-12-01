import { post } from './client'
import type { RecordIdentity } from './records'
import type { PatientFeatures, Tier } from './scoring'

// mirrors POST /cohort/score in api/cohort.py
export type ScoredRow = {
  line: number // line in the uploaded file (the header is line 1)
  identity: { [K in keyof RecordIdentity]-?: string | null }
  features: PatientFeatures
  probability: number
  tier: Tier
  action: string
}

export type CohortResult = {
  total_rows: number
  rows: ScoredRow[] // ranked, highest risk first
  errors: { line: number; reasons: string[] }[]
  ignored_columns: string[]
  counts: Record<Tier, number>
  expected_readmissions: number
  high_threshold: number
  medium_threshold: number
}

export const scoreCsv = (csv: string) => post<CohortResult>('/cohort/score', { csv })

// POST /records/batch: save scored rows (re-scored on the server), optionally onto the queue
export const saveBatch = (rows: ScoredRow[], addToQueue: boolean) =>
  post<{ saved: number; ids: number[]; in_queue: boolean }>('/records/batch', {
    records: rows.map((r) => ({ identity: r.identity, features: r.features })),
    add_to_queue: addToQueue,
  })
