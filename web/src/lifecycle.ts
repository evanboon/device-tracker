/* Lifecycle states and the summary counts (FR-06) shared by the Summary page and the inventory count strip. */

import type { WorkstationRecord } from './api'

export type LifeState = 'covered' | 'lapsed' | 'replace' | 'excepted' | 'unknown' | 'retired'

/**
 * Compare stored warranty and replacement dates with the browser's local calendar date.
 */
export function lifecycle(w: WorkstationRecord, today: string): LifeState {
  if (w.status === 'Retired') return 'retired'
  if (w.replacementException) return 'excepted'
  if (w.warranty?.eligibleDate && w.warranty.eligibleDate <= today) return 'replace'
  if (!w.warranty?.expiry) return 'unknown'
  return w.warranty.expiry < today ? 'lapsed' : 'covered'
}

/**
 * Add whole days to a YYYY-MM-DD date without involving time zones.
 */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export const EXPIRING_DAYS = 90
const STALE_DAYS = 90

type Bucket = { label: string; hint: string; test: (w: WorkstationRecord, today: string) => boolean }

const inService = (w: WorkstationRecord) => w.status !== 'Retired'

/**
 * Every count the app can show. Each one is also a filter, so selecting a
 * count opens exactly the records it counted (FR-06). The first six match the
 * columns of the workbook's Office Summary sheet and the requirements list.
 */
export const BUCKETS = {
  total: { label: 'Total', hint: 'In service (not retired)', test: (w) => inService(w) },
  active: { label: 'Active', hint: 'Status is Active', test: (w) => w.status === 'Active' },
  spare: { label: 'Spare', hint: 'Status is Spare', test: (w) => w.status === 'Spare' },
  lapsed: {
    label: 'Out of warranty', hint: 'In service, warranty expiry has passed',
    test: (w, today) => inService(w) && !!w.warranty?.expiry && w.warranty.expiry < today,
  },
  eligible: {
    label: 'Replacement eligible', hint: 'In service, eligible date has passed, no hold',
    test: (w, today) => inService(w) && !w.replacementException && !!w.warranty?.eligibleDate && w.warranty.eligibleDate <= today,
  },
  review: { label: 'Needs review', hint: 'Status is Needs Review', test: (w) => w.status === 'Needs Review' },
  expiring: {
    label: `Warranty ends within ${EXPIRING_DAYS} days`, hint: 'In service, still covered today',
    test: (w, today) => inService(w) && !!w.warranty?.expiry && w.warranty.expiry >= today && w.warranty.expiry <= addDays(today, EXPIRING_DAYS),
  },
  hold: { label: 'Replacement on hold', hint: 'Has a replacement exception', test: (w) => inService(w) && !!w.replacementException },
  // Data-quality checks (FR-07) that the stored data supports.
  noWarranty: { label: 'No warranty date', hint: 'Call the service desk for the expiry date', test: (w) => inService(w) && !w.warranty?.expiry },
  noModel: { label: 'No model', hint: 'Not matched to a device model', test: (w) => inService(w) && !w.model },
  noDepartment: { label: 'No department', hint: 'Department not set', test: (w) => inService(w) && !w.department },
  activeUnassigned: { label: 'Active but unassigned', hint: 'Status is Active with no assigned user', test: (w) => w.status === 'Active' && !w.assignedUser },
  stale: {
    label: `No sign-in for ${STALE_DAYS}+ days`, hint: 'In service, last sign-in is old or missing',
    test: (w, today) => inService(w) && (!w.lastLoginDate || w.lastLoginDate.slice(0, 10) < addDays(today, -STALE_DAYS)),
  },
  retired: { label: 'Retired', hint: 'Kept for history', test: (w) => w.status === 'Retired' },
} satisfies Record<string, Bucket>

export type BucketId = keyof typeof BUCKETS

export const SUMMARY_COLUMNS: BucketId[] = ['total', 'active', 'spare', 'lapsed', 'eligible', 'review']
export const QUALITY_CHECKS: BucketId[] = ['noWarranty', 'noModel', 'noDepartment', 'activeUnassigned', 'stale']

/**
 * Count each requested bucket in one pass over the records.
 */
export function countBuckets(records: WorkstationRecord[], ids: BucketId[], today: string) {
  const counts = Object.fromEntries(ids.map((id) => [id, 0])) as Record<BucketId, number>
  for (const w of records) for (const id of ids) if (BUCKETS[id].test(w, today)) counts[id]++
  return counts
}
