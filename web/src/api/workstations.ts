/* Workstation API types and writes. */

import { requestJson } from './client'

export type Status = 'Active' | 'Spare' | 'Needs Review' | 'Retired'

export interface Site {
  id: number
  name: string
  code: string
}

export interface WorkstationOptions {
  sites: (Site & { active: boolean; color: string | null })[]
  departments: { id: number; name: string }[]
  statuses: Status[]
}

export interface WorkstationRecord {
  serviceTag: string
  name: string | null
  status: Status
  assignedUser: string | null
  primaryUser: string | null
  location: string | null
  purchaseOrder: string | null
  notes: string | null
  lastImagedDate: string | null
  lastLoginDate: string | null
  osVersion: string | null
  site: Site
  department: { id: number; name: string } | null
  model: { id: number; manufacturer: string; name: string } | null
  warranty: { expiry: string | null; eligibleDate: string | null; manuallyPopulated: boolean } | null
  replacementException: { reason: string; addedBy: string | null; dateFlagged: string } | null
}

export interface HistoryRecord {
  id: number
  field: string | null
  oldValue: string | null
  newValue: string | null
  source: string | null
  actor: string | null
  changedAt: string
  oldSiteName: string | null
  newSiteName: string | null
  previousSnapshot: { name: string | null; primaryUser: string | null; status: string | null; location: string | null } | null
}

export interface ManualFields {
  siteId: number
  departmentId: number | null
  status: Status
  assignedUser: string | null
  location: string | null
  purchaseOrder: string | null
  notes: string | null
}

/**
 * POST /api/workstations
 * Create a workstation using its tag and the manual field values.
 */
export function createWorkstation(serviceTag: string, fields: ManualFields) {
  return requestJson<WorkstationRecord>('/api/workstations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ serviceTag, ...fields }),
  })
}

export type WorkstationPatch = Partial<ManualFields & { serviceTag: string }>

/**
 * PATCH /api/workstations/:serviceTag
 * Save supplied manual fields or correct the service tag. Omitted fields retain their values.
 */
export function updateWorkstation(tag: string, fields: WorkstationPatch) {
  return requestJson<WorkstationRecord>(`/api/workstations/${encodeURIComponent(tag)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  })
}

/**
 * DELETE /api/workstations/:serviceTag
 * Remove a workstation and its linked history and replacement hold.
 */
export function deleteWorkstation(tag: string) {
  return requestJson<{ deleted: true }>(`/api/workstations/${encodeURIComponent(tag)}`, { method: 'DELETE' })
}
