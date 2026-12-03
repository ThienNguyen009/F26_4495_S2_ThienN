import { post, request } from './client'
import type { PatientFeatures, Tier } from './scoring'

export type Decision = {
  decision: 'accepted' | 'overridden'
  action: string
  reason: string | null
  by: string | null
  at: string
}

// mirrors GET /queue in api/queue.py
export type QueuePatient = {
  encounter_id: string // ENC-… for demo patients; the saved encounter ref or REC-… for saved records
  source: 'demo' | 'saved'
  record_id: number | null
  patient_name: string | null
  age_band: string
  diag_1_group: string
  time_in_hospital: number
  number_inpatient: number
  num_medications: number
  disposition_group: string
  probability: number
  tier: Tier
  action: string
  decision: Decision | null
}

export type Queue = {
  patients: QueuePatient[]
  counts: Record<Tier, number>
  expected_readmissions: number
  high_threshold: number
  medium_threshold: number
  actions: Record<Tier, string>
}

// mirrors GET /queue/{encounter_id}
export type PatientDetail = {
  encounter_id: string
  patient_name: string | null // null when the source is de-identified
  record: PatientFeatures
  probability: number
  tier: Tier
  high_threshold: number
  medium_threshold: number
  base_rate: number
  contributions: { feature: string; value: number }[]
  action: string
  actions: Record<Tier, string>
  decision: Decision | null
}

export type DecisionIn = { decision: Decision['decision']; action: string; reason?: string }

// demo patients open by encounter; saved records open their own record page
export const patientHref = (p: QueuePatient) =>
  p.source === 'saved' ? `/patient/record/${p.record_id}` : `/patient/${p.encounter_id}`

// review order: undecided patients first, each group keeping the API's highest-risk-first order
export const reviewOrder = (patients: QueuePatient[]) => [
  ...patients.filter((p) => !p.decision),
  ...patients.filter((p) => p.decision),
]

// the next undecided patient after a decision on `currentHref`, or null when the queue is done
export async function nextPending(currentHref: string): Promise<QueuePatient | null> {
  const { patients } = await getQueue()
  return patients.find((p) => !p.decision && patientHref(p) !== currentHref) ?? null
}

export const getQueue = () => request<Queue>('/queue')
export const getPatient = (encounterId: string) => request<PatientDetail>(`/queue/${encodeURIComponent(encounterId)}`)
export const saveDecision = (encounterId: string, body: DecisionIn) =>
  post<Decision>(`/queue/${encodeURIComponent(encounterId)}/decision`, body)
