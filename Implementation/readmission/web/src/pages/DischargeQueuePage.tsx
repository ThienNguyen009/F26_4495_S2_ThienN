import {
  Alert,
  Button,
  Group,
  Loader,
  Menu,
  Progress,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
  Tooltip,
} from '@mantine/core'
import { useEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { getQueue, patientHref, reviewOrder, type Queue, type QueuePatient } from '../api/queue'
import { AgeBand, AgeBandLabel } from '../components/AgeBand'
import type { Tier } from '../api/scoring'
import classes from './DischargeQueuePage.module.css'

const TIERS: Tier[] = ['high', 'medium', 'low']
const TIER_LABEL: Record<Tier, string> = { high: 'High', medium: 'Medium', low: 'Low' }
const TIER_COLOR: Record<Tier, string> = { high: 'var(--risk-high)', medium: 'var(--risk-medium)', low: 'var(--risk-low)' }

type StatusFilter = 'pending' | 'done' | 'all'

const tierStyle = (tier: Tier) => ({ '--tier': TIER_COLOR[tier] }) as CSSProperties

const statusOf = (p: QueuePatient) =>
  !p.decision ? 'Pending' : p.decision.decision === 'accepted' ? 'Assigned' : 'Overridden'

// the action the follow-up team should carry out: the clinician's override, else the model's recommendation
const finalAction = (p: QueuePatient) => (p.decision?.decision === 'overridden' ? p.decision.action : p.action)

const csvCell = (v: string | null) => `"${(v ?? '').replace(/"/g, '""')}"`

function exportWorklist(rows: QueuePatient[]) {
  const header = ['encounter', 'patient_name', 'source', 'age_band', 'primary_dx_group', 'los_days',
    'prior_admissions', 'medications', 'risk', 'tier', 'status', 'action', 'override_reason']
  const lines = rows.map((r) => [csvCell(r.encounter_id), csvCell(r.patient_name), r.source, r.age_band,
    r.diag_1_group, r.time_in_hospital, r.number_inpatient, r.num_medications, r.probability.toFixed(2), r.tier,
    statusOf(r).toLowerCase(), csvCell(finalAction(r)), csvCell(r.decision?.reason ?? null)].join(','))
  const url = URL.createObjectURL(new Blob([[header.join(','), ...lines].join('\n') + '\n'], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `discharge_worklist_${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export function DischargeQueuePage() {
  const [queue, setQueue] = useState<Queue | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tier, setTier] = useState<Tier | 'all'>('all')
  const [status, setStatus] = useState<StatusFilter>('all')

  useEffect(() => {
    getQueue().then(setQueue, (e: Error) => setError(e.message))
  }, [])

  const patients = queue ? reviewOrder(queue.patients) : []
  const rows = patients.filter(
    (p) =>
      (tier === 'all' || p.tier === tier) &&
      (status === 'all' || (status === 'pending' ? !p.decision : !!p.decision)),
  )
  // bars are relative to the riskiest patient so the ranking stays readable at low base rates
  const maxRisk = Math.max(...patients.map((p) => p.probability), 0.01)
  const total = patients.length
  const reviewed = patients.filter((p) => p.decision).length
  const highPending = patients.filter((p) => p.tier === 'high' && !p.decision).length
  const savedInQueue = patients.filter((p) => p.source === 'saved').length

  return (
    <Stack gap="lg" className={classes.page}>
      <Group justify="space-between" align="flex-end" gap="md">
        <div>
          <Title order={1} fz={30} fw={800} lts={-0.5}>
            Discharges scheduled today
          </Title>
          <Text size="sm" c="gray.7" mt={4}>
            Review each patient, highest risk first → accept or override the recommended action → export the
            worklist for the follow-up team.
          </Text>
        </div>
        <Group gap="sm">
          <Menu position="bottom-end" shadow="sm">
            <Menu.Target>
              <Button variant="default" radius="md" disabled={!queue}>
                {tier === 'all' ? 'All tiers' : `${TIER_LABEL[tier]} risk only`}
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item onClick={() => setTier('all')}>All tiers</Menu.Item>
              {TIERS.map((t) => (
                <Menu.Item key={t} onClick={() => setTier(t)} leftSection={<span className={classes.dot} style={tierStyle(t)} />}>
                  {TIER_LABEL[t]} risk
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
          <Tooltip label="Downloads the rows shown below, with each patient's final action and status" withArrow>
            <Button radius="md" disabled={!rows.length} onClick={() => exportWorklist(rows)}>
              Export for follow-up team
            </Button>
          </Tooltip>
        </Group>
      </Group>

      {error && (
        <Alert variant="light" color="red" title="Could not load the queue">
          {error}
        </Alert>
      )}

      <div className={classes.progressCard}>
        <Group justify="space-between" align="baseline" gap="md">
          <Text fw={700}>
            {queue ? `${reviewed} of ${total} reviewed` : 'Loading patients'}
            {savedInQueue ? (
              <Text span size="sm" c="gray.7" fw={400}>
                {' '}
                · {savedInQueue} added by staff
              </Text>
            ) : null}
          </Text>
          {queue && (
            <Text size="sm" fw={600} c={highPending ? 'var(--risk-high)' : 'brand.8'}>
              {reviewed === total
                ? 'All patients reviewed. Export the worklist for follow-up.'
                : highPending
                  ? `${highPending} high-risk ${highPending === 1 ? 'patient' : 'patients'} still pending`
                  : 'All high-risk patients reviewed'}
            </Text>
          )}
        </Group>
        <Progress value={total ? (reviewed / total) * 100 : 0} color="brand" size="sm" radius="xl" mt="xs" />
      </div>

      <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="md">
        {TIERS.map((t) => (
          <button
            key={t}
            type="button"
            className={classes.stat}
            style={tierStyle(t)}
            data-active={tier === t || undefined}
            onClick={() => setTier(tier === t ? 'all' : t)}
          >
            <Text size="sm" className={classes.statLabel}>
              <span className={classes.dot} />
              {TIER_LABEL[t]} risk
            </Text>
            <div className={classes.statValue}>{queue ? queue.counts[t] : '–'}</div>
            <Text size="xs" c="gray.7">
              {queue?.actions[t] ?? ' '}
            </Text>
          </button>
        ))}
        <div className={classes.stat}>
          <Text size="sm" className={classes.statLabel}>
            Expected readmissions
          </Text>
          <div className={classes.statValue}>{queue ? queue.expected_readmissions.toFixed(1) : '–'}</div>
          <Text size="xs" c="gray.7">
            Sum of predicted risk across today’s cohort
          </Text>
        </div>
      </SimpleGrid>

      <Group justify="space-between" gap="sm">
        <SegmentedControl
          size="sm"
          radius="md"
          value={status}
          onChange={(v) => setStatus(v as StatusFilter)}
          data={[
            { value: 'all', label: `All (${total})` },
            { value: 'pending', label: `Pending (${total - reviewed})` },
            { value: 'done', label: `Reviewed (${reviewed})` },
          ]}
        />
        <Text size="xs" c="gray.6">
          Pending patients are listed first.
        </Text>
      </Group>

      <div className={classes.tableWrap}>
        {!queue && !error ? (
          <Group justify="center" p="xl">
            <Loader size="sm" color="brand" />
          </Group>
        ) : (
          <Table.ScrollContainer minWidth={1000}>
            <Table verticalSpacing="sm" horizontalSpacing="md" className={classes.table}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Encounter</Table.Th>
                  <Table.Th>
                    <AgeBandLabel />
                  </Table.Th>
                  <Table.Th>Primary dx group</Table.Th>
                  <Table.Th ta="right">LOS</Table.Th>
                  <Table.Th ta="right">Prior adm.</Table.Th>
                  <Table.Th ta="right">Meds</Table.Th>
                  <Table.Th>Risk</Table.Th>
                  <Table.Th>Action</Table.Th>
                  <Table.Th>Status</Table.Th>
                  <Table.Th />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((p) => (
                  <Table.Tr
                    key={`${p.source}-${p.record_id ?? p.encounter_id}`}
                    style={tierStyle(p.tier)}
                    className={p.decision ? classes.decided : undefined}
                  >
                    <Table.Td>
                      <Group gap={8} wrap="nowrap">
                        <Link to={patientHref(p)} className={classes.encounter}>
                          {p.encounter_id}
                        </Link>
                        {p.source === 'saved' && <span className={classes.savedTag}>Saved</span>}
                      </Group>
                      {p.patient_name && (
                        <Text size="xs" c="gray.7">
                          {p.patient_name}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <AgeBand band={p.age_band} />
                    </Table.Td>
                    <Table.Td>{p.diag_1_group}</Table.Td>
                    <Table.Td ta="right">{p.time_in_hospital} d</Table.Td>
                    <Table.Td ta="right">{p.number_inpatient}</Table.Td>
                    <Table.Td ta="right">{p.num_medications}</Table.Td>
                    <Table.Td>
                      <Group gap={10} wrap="nowrap">
                        <span className={classes.bar}>
                          <span style={{ width: `${(p.probability / maxRisk) * 100}%` }} />
                        </span>
                        <span className={classes.prob}>{p.probability.toFixed(2)}</span>
                        <span className={classes.badge}>{TIER_LABEL[p.tier]}</span>
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      {finalAction(p)}
                      {!p.decision && (
                        <Text size="xs" c="gray.6">
                          Recommended
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Tooltip label={p.decision?.reason ? `Reason: ${p.decision.reason}` : null} disabled={!p.decision?.reason} withArrow>
                        <span className={classes.status} data-status={statusOf(p).toLowerCase()}>
                          {statusOf(p)}
                        </span>
                      </Tooltip>
                    </Table.Td>
                    <Table.Td ta="right">
                      {p.decision ? (
                        <Button component={Link} to={patientHref(p)} variant="subtle" size="xs" radius="md">
                          View
                        </Button>
                      ) : (
                        <Button component={Link} to={patientHref(p)} size="xs" radius="md">
                          Review
                        </Button>
                      )}
                    </Table.Td>
                  </Table.Tr>
                ))}
                {queue && !rows.length && (
                  <Table.Tr>
                    <Table.Td colSpan={10} ta="center" c="gray.6" py="xl">
                      {status === 'pending' ? 'Nothing pending here. Every patient in this view is reviewed.' : 'No patients match these filters.'}
                    </Table.Td>
                  </Table.Tr>
                )}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </div>

      {queue && (
        <Text size="xs" c="gray.6">
          About these scores: demo cohort of held-out test encounters, scored by the same model as Score one
          patient. High risk is {queue.high_threshold.toFixed(2)} or above and medium is{' '}
          {queue.medium_threshold.toFixed(2)} or above (the top 10% and next 10% of validation patients). Risk bars
          are scaled to the highest score in this cohort.{' '}
          <Link to="/threshold" className={classes.howLink}>
            How were these cut-offs chosen?
          </Link>
        </Text>
      )}
    </Stack>
  )
}
