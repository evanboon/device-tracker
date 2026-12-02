/* Browse and maintain the site, department, model, and warranty catalogues. */

import { useState, type FormEvent } from 'react'
import {
  ApiError, cataloguePath, createCatalogueRecord, updateCatalogueRecord, useApiRead,
  type Catalogue, type CatalogueFields, type CatalogueRecord,
} from '../api'

import WarrantyList from './WarrantyList'

type TextField = {
  key: 'name' | 'code' | 'city' | 'provinceState' | 'manufacturer'
  label: string
  max: number
  required?: boolean
}

const CATALOGUES: Record<Catalogue, { title: string; item: string; fields: TextField[] }> = {
  sites: {
    title: 'Sites', item: 'site',
    fields: [
      { key: 'name', label: 'Site name', max: 50, required: true },
      { key: 'code', label: 'Site code', max: 10, required: true },
      { key: 'city', label: 'City', max: 100 },
      { key: 'provinceState', label: 'Province or state', max: 50 },
    ],
  },
  departments: {
    title: 'Departments', item: 'department',
    fields: [{ key: 'name', label: 'Department name', max: 50, required: true }],
  },
  models: {
    title: 'Models', item: 'model',
    fields: [
      { key: 'name', label: 'Model name', max: 50, required: true },
      { key: 'manufacturer', label: 'Manufacturer', max: 50, required: true },
    ],
  },
}

const CATALOGUE_KEYS = ['sites', 'departments', 'models', 'warranties'] as const
type Tab = (typeof CATALOGUE_KEYS)[number]

/**
 * Build the form's initial values using only fields supported by the collection.
 * Use blank strings for optional text controls and default new sites to active.
 */
function initialFields(catalogue: Catalogue, record: CatalogueRecord | null): CatalogueFields {
  const fields: CatalogueFields = {}
  for (const { key } of CATALOGUES[catalogue].fields) fields[key] = record?.[key] ?? ''
  if (catalogue === 'sites') fields.active = record?.active ?? true
  return fields
}

/**
 * Trim editable text, convert blank optional values to null, and build the request.
 * For an edit, send only changed fields so other saved values remain intact.
 */
function saveFields(catalogue: Catalogue, draft: CatalogueFields, record: CatalogueRecord | null): CatalogueFields {
  const request: CatalogueFields = {}
  for (const { key } of CATALOGUES[catalogue].fields) {
    const value = draft[key]?.trim() ?? ''
    const previous = record?.[key]?.trim() ?? ''
    if (!record || value !== previous) {
      if (key === 'city' || key === 'provinceState') request[key] = value || null
      else request[key] = value
    }
  }
  if (catalogue === 'sites' && (!record || draft.active !== record.active)) request.active = draft.active
  return request
}

/**
 * Show the catalogue tabs and mount only the selected collection.
 * Finish or cancel an open form before switching tabs within this page.
 */
export default function SitesAndLists({ onSaved }: { onSaved: () => void }) {
  const [tab, setTab] = useState<Tab>('sites')
  const [editing, setEditing] = useState(false)

  return (
    <section className="h-full overflow-y-auto bg-sheet" aria-labelledby="catalogue-title">
      <div className="mx-auto max-w-[960px] px-5 py-6">
        <h1 id="catalogue-title" className="text-2xl font-semibold">Sites and lists</h1>
        <nav aria-label="Catalogues" className="mt-4 flex gap-5 overflow-x-auto border-b border-rule">
          {CATALOGUE_KEYS.map((key) => (
            <button key={key} type="button" aria-pressed={key === tab} disabled={editing}
              onClick={() => setTab(key)}
              className={`shrink-0 border-b-2 pb-2 ${key === tab ? 'border-ink font-semibold' : 'border-transparent text-ink-2'}`}>
              {key === 'warranties' ? 'Warranties' : CATALOGUES[key].title}
            </button>
          ))}
        </nav>
        {tab === 'warranties'
          ? <WarrantyList onSaved={onSaved} onEditingChange={setEditing} />
          : <CataloguePanel key={tab} catalogue={tab} onSaved={onSaved} onEditingChange={setEditing} />}
      </div>
    </section>
  )
}

/**
 * Fetch and maintain a catalogue whose records are addressed by numeric ID.
 * The undefined editor is closed, null creates a record, and a record edits it.
 */
function CataloguePanel({ catalogue, onSaved, onEditingChange }: {
  catalogue: Catalogue
  onSaved: () => void
  onEditingChange: (editing: boolean) => void
}) {
  const [editor, setEditor] = useState<CatalogueRecord | null>()
  const [message, setMessage] = useState('')
  const { state, retry } = useApiRead<CatalogueRecord[]>(cataloguePath(catalogue))
  const config = CATALOGUES[catalogue]

  /**
   * Open an add or edit form and keep tabs locked until it closes.
   */
  function openEditor(record: CatalogueRecord | null) {
    setMessage('')
    setEditor(record)
    onEditingChange(true)
  }

  /**
   * Close the form and allow navigation to other catalogues.
   */
  function closeEditor() {
    setEditor(undefined)
    onEditingChange(false)
  }

  /**
   * Close a successful form and refresh this collection and the inventory.
   */
  function saved(record: CatalogueRecord) {
    setMessage(`${record.name} saved.`)
    closeEditor()
    retry()
    onSaved()
  }

  return (
    <>
      <div className="my-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{config.title}</h2>
        <button type="button" className="btn" disabled={editor !== undefined} onClick={() => openEditor(null)}>
          Add {config.item}
        </button>
      </div>
      {message && <p className="mb-3 text-ink-2" role="status">{message}</p>}
      {editor !== undefined && (
        <CatalogueForm catalogue={catalogue} record={editor} onSaved={saved} onCancel={closeEditor} />
      )}
      {state.phase === 'loading' && <p role="status">Loading {config.title.toLowerCase()}…</p>}
      {state.phase === 'error' && (
        <div className="space-y-2" role="alert">
          <p>Could not load {config.title.toLowerCase()}. {state.message}</p>
          <button type="button" className="btn" onClick={retry}>Retry</button>
        </div>
      )}
      {state.phase === 'ready' && (
        <CatalogueTable catalogue={catalogue} rows={state.data} editing={editor !== undefined} onEdit={openEditor} />
      )}
    </>
  )
}

/**
 * Render an ordered collection using its own columns and an edit action for each row.
 */
function CatalogueTable({ catalogue, rows, editing, onEdit }: {
  catalogue: Catalogue
  rows: CatalogueRecord[]
  editing: boolean
  onEdit: (record: CatalogueRecord) => void
}) {
  const { title, fields } = CATALOGUES[catalogue]
  if (!rows.length) return <p className="text-ink-2">No {title.toLowerCase()} yet.</p>

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left" aria-label={title}>
        <thead>
          <tr className="border-b border-rule text-sm text-ink-2">
            {fields.map(({ key, label }) => <th key={key} scope="col" className="px-2 py-2">{label}</th>)}
            {catalogue === 'sites' && <th scope="col" className="px-2 py-2">Status</th>}
            <th scope="col" className="px-2 py-2 text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-rule-2">
              {fields.map(({ key }) => <td key={key} className="px-2 py-2">{row[key] ?? '—'}</td>)}
              {catalogue === 'sites' && <td className="px-2 py-2">{row.active ? 'Active' : 'Inactive'}</td>}
              <td className="px-2 py-2 text-right">
                <button type="button" className="btn btn-sm" disabled={editing}
                  aria-label={`Edit ${row.name}`} onClick={() => onEdit(row)}>Edit</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Submit catalogue changes while keeping the draft if the API rejects a field.
 */
function CatalogueForm({ catalogue, record, onSaved, onCancel }: {
  catalogue: Catalogue
  record: CatalogueRecord | null
  onSaved: (record: CatalogueRecord) => void
  onCancel: () => void
}) {
  const [draft, setDraft] = useState(() => initialFields(catalogue, record))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const { item, fields } = CATALOGUES[catalogue]
  const request = saveFields(catalogue, draft, record)
  const hasChanges = Object.keys(request).length > 0
  const hasFieldError = fields.some(({ key }) => key === error?.field) || (catalogue === 'sites' && error?.field === 'active')

  /**
   * Save the form and keep server-side validation and conflict messages visible.
   */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || !hasChanges) return
    setSaving(true)
    setError(null)
    try {
      onSaved(record
        ? await updateCatalogueRecord(catalogue, record.id, request)
        : await createCatalogueRecord(catalogue, request))
    } catch (failure) {
      setError(failure instanceof ApiError ? failure
        : new ApiError(failure instanceof Error ? failure.message : 'Could not save the catalogue entry.'))
    } finally {
      setSaving(false)
    }
  }

  /**
   * Update one field and dismiss errors tied to its previous value.
   */
  function change<K extends keyof CatalogueFields>(field: K, value: CatalogueFields[K]) {
    setDraft((current) => ({ ...current, [field]: value }))
    if (!error?.field || error.field === field) setError(null)
  }

  return (
    <form onSubmit={submit} className="mb-5 rounded-md border border-rule p-4">
      <h3 className="mb-3 font-semibold">{record ? `Edit ${record.name}` : `Add ${item}`}</h3>
      <fieldset disabled={saving} className="grid min-w-0 gap-3 sm:grid-cols-2">
        {fields.map(({ key, label, max, required }) => (
          <label key={key} className="block space-y-1">
            <span className="block font-medium">{label}</span>
            <input className="input" value={draft[key] ?? ''} maxLength={max} required={required}
              aria-invalid={error?.field === key} onChange={(event) => change(key, event.target.value)} />
            {error?.field === key && <span className="block text-review" role="alert">{error.message}</span>}
          </label>
        ))}
        {catalogue === 'sites' && (
          <div className="sm:col-span-2">
            <label className="flex items-center gap-2 font-medium">
              <input type="checkbox" checked={draft.active ?? true} onChange={(event) => change('active', event.target.checked)} />
              Active site
            </label>
            <p className="mt-1 text-sm text-ink-2">Inactive sites keep their current workstations and cannot receive new assignments.</p>
            {error?.field === 'active' && <p className="text-review" role="alert">{error.message}</p>}
          </div>
        )}
      </fieldset>
      {error && !hasFieldError && <p className="mt-2 text-review" role="alert">{error.message}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn" disabled={saving} onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn" disabled={saving || !hasChanges}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  )
}
