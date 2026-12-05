/* Site, department, and model catalogue API. */

import { requestJson } from './client'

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
  color?: string | null
  manufacturer?: string
}

export type CatalogueFields = Partial<Omit<CatalogueRecord, 'id'>>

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
 * DELETE /api/sites/:id, /api/departments/:id, or /api/models/:id
 * Remove a catalogue record by ID. An occupied site returns a conflict.
 */
export function deleteCatalogueRecord(catalogue: Catalogue, id: number) {
  return requestJson<{ deleted: true }>(`${cataloguePath(catalogue)}/${id}`, { method: 'DELETE' })
}
