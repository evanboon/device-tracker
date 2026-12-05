/* Warranty catalogue API. */

import { requestJson } from './client'

export interface WarrantyRecord {
  serviceTag: string
  warrantyExpiry: string | null
}

/** GET /api/warranties lists warranties by service tag. */
export const warrantiesPath = '/api/warranties'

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

/**
 * DELETE /api/warranties/:serviceTag
 * Remove the warranty for a tag. Any linked workstation remains in inventory.
 */
export function deleteWarranty(serviceTag: string) {
  return requestJson<{ deleted: true }>(`${warrantiesPath}/${encodeURIComponent(serviceTag)}`, { method: 'DELETE' })
}
