/* Read and update inventory and catalogues through the same-origin API. */

import { useEffect, useState } from 'react'

export type Status = 'Active' | 'Spare' | 'Needs Review' | 'Retired'

export interface Site {
  id: number
  name: string
  code: string
}

export type Catalogue = 'sites' | 'departments' | 'models'

// All catalogue responses have an ID and name. The other fields are specific
// to the selected collection and are defined by its form and table columns.
export interface CatalogueRecord {
  id: number
  name: string
  code?: string
  city?: string | null
  provinceState?: string | null
  active?: boolean
  manufacturer?: string
}

export type CatalogueFields = Partial<Omit<CatalogueRecord, 'id'>>

export interface WarrantyRecord {
  serviceTag: string
  warrantyExpiry: string | null
}

export const warrantiesPath = '/api/warranties'

export interface WorkstationOptions {
  sites: (Site & { active: boolean })[]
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

export class ApiError extends Error {
  /** Carry the backend's field name so forms can place errors beside an input. */
  constructor(message: string, readonly field?: string) {
    super(message)
  }
}

type ReadState<T> =
  | { phase: 'loading' }
  | { phase: 'ready'; data: T }
  | { phase: 'error'; message: string }

/**
 * Call a same-origin JSON endpoint and surface API or connection errors.
 */
async function requestJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    const headers = new Headers(options.headers)
    headers.set('Accept', 'application/json')
    response = await fetch(path, { ...options, cache: 'no-store', headers })
  } catch {
    throw new Error('Could not reach the Device Tracker API.')
  }
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(typeof body?.error === 'string' ? body.error : `The API returned HTTP ${response.status}.`, typeof body?.field === 'string' ? body.field : undefined)
  }
  if (body === null) throw new Error('The API did not return a JSON response.')
  return body as T
}

/**
 * Load a resource, cancel obsolete requests, and expose a retry action.
 * A changed revision also refreshes the resource after a write elsewhere.
 */
export function useApiRead<T>(path: string, revision = 0) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ path: string; attempt: number; revision: number; state: ReadState<T> }>()
  useEffect(() => {
    const controller = new AbortController()
    /**
     * Publish the response only while its request is still current.
     */
    const settle = (state: ReadState<T>) => {
      if (!controller.signal.aborted) setResult({ path, attempt, revision, state })
    }
    void requestJson<T>(path, { signal: controller.signal }).then(
      (data) => settle({ phase: 'ready', data }),
      (error: Error) => settle({ phase: 'error', message: error.message }),
    )
    return () => controller.abort()
  }, [path, attempt, revision])

  // Never display a response from a previous path or retry attempt.
  const state: ReadState<T> = result?.path === path && result.attempt === attempt && result.revision === revision
    ? result.state : { phase: 'loading' }
  return { state, retry: () => setAttempt((value) => value + 1) }
}

/**
 * GET /api/sites, /api/departments, or /api/models
 * Return the URL of a supported catalogue collection for useApiRead.
 */
export function cataloguePath(catalogue: Catalogue) {
  return `/api/${catalogue}`
}

/**
 * POST /api/sites, /api/departments, or /api/models
 * Create a catalogue record and return its assigned ID and saved values.
 */
export function createCatalogueRecord(catalogue: Catalogue, fields: CatalogueFields) {
  return requestJson<CatalogueRecord>(cataloguePath(catalogue), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  })
}

/**
 * PATCH /api/sites/:id, /api/departments/:id, or /api/models/:id
 * Update only the supplied catalogue fields and return the saved record.
 */
export function updateCatalogueRecord(catalogue: Catalogue, id: number, fields: CatalogueFields) {
  return requestJson<CatalogueRecord>(`${cataloguePath(catalogue)}/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  })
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

/**
 * PATCH /api/workstations/:serviceTag
 * Send only the manual fields the caller intends to change.
 */
export function updateWorkstation(tag: string, fields: Partial<ManualFields>) {
  return requestJson<WorkstationRecord>(`/api/workstations/${encodeURIComponent(tag)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  })
}

/**
 * POST /api/warranties
 * Record an expiry by serial number, even before the workstation exists.
 */
export function createWarranty(serviceTag: string, warrantyExpiry: string) {
  return requestJson<WarrantyRecord>(warrantiesPath, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ serviceTag, warrantyExpiry }),
  })
}

/**
 * PATCH /api/warranties/:serviceTag
 * Correct the calendar expiry without changing the warranty's serial number.
 */
export function updateWarranty(serviceTag: string, warrantyExpiry: string) {
  return requestJson<WarrantyRecord>(`${warrantiesPath}/${encodeURIComponent(serviceTag)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ warrantyExpiry }),
  })
}

export type AskResult =
  | { kind: 'answer'; explanation: string; sql: string; columns: string[]; rows: unknown[][]; truncated: boolean }
  | { kind: 'refuse'; explanation: string }
  | { kind: 'error'; error: string; sql?: string }

/**
 * GET /api/ask
 * Report whether the server has Ask configured.
 */
export const askStatusPath = '/api/ask'

/**
 * POST /api/ask
 * Send a plain-English question. Blocked or failed queries come back as
 * kind "error", with the generated SQL when there was one.
 */
export type AskHistoryTurn = { question: string; explanation: string; sql?: string }

export async function askQuestion(question: string, history: AskHistoryTurn[] = [], signal?: AbortSignal): Promise<AskResult> {
  let response: Response
  try {
    response = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ question, history }),
      signal,
    })
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error
    return { kind: 'error', error: 'Could not reach the Device Tracker API.' }
  }
  const body = await response.json().catch(() => null)
  if (!response.ok || body === null) {
    return {
      kind: 'error',
      error: typeof body?.error === 'string' ? body.error : `The API returned HTTP ${response.status}.`,
      ...(typeof body?.sql === 'string' ? { sql: body.sql } : {}),
    }
  }
  return body as AskResult
}
