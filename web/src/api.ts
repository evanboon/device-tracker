/* Read live inventory through the same-origin API and track request state. */

import { useEffect, useState } from 'react'

export type Status = 'Active' | 'Spare' | 'Needs Review' | 'Retired'

export interface Site {
  id: number
  name: string
  code: string
}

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

type ReadState<T> =
  | { phase: 'loading' }
  | { phase: 'ready'; data: T }
  | { phase: 'error'; message: string }

/**
 * Read a same-origin JSON endpoint and surface API or connection errors.
 */
async function getJson<T>(path: string, signal: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, { signal, cache: 'no-store', headers: { Accept: 'application/json' } })
  } catch {
    throw new Error('Could not reach the Device Tracker API.')
  }
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(typeof body?.error === 'string' ? body.error : `The API returned HTTP ${response.status}.`)
  }
  if (body === null) throw new Error('The API did not return a JSON response.')
  return body as T
}

/**
 * Load a resource, cancel obsolete requests, and expose a retry action.
 */
export function useApiRead<T>(path: string) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ path: string; attempt: number; state: ReadState<T> }>()
  useEffect(() => {
    const controller = new AbortController()
    /**
     * Publish the response only while its request is still current.
     */
    const settle = (state: ReadState<T>) => {
      if (!controller.signal.aborted) setResult({ path, attempt, state })
    }
    void getJson<T>(path, controller.signal).then(
      (data) => settle({ phase: 'ready', data }),
      (error: Error) => settle({ phase: 'error', message: error.message }),
    )
    return () => controller.abort()
  }, [path, attempt])

  // Never display a response from a previous path or retry attempt.
  const state: ReadState<T> = result?.path === path && result.attempt === attempt
    ? result.state : { phase: 'loading' }
  return { state, retry: () => setAttempt((value) => value + 1) }
}
