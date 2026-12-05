/* Browse and maintain the site, department, model, and warranty catalogues. */

import { useId, useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import { cataloguePath, createCatalogueRecord, deleteCatalogueRecord, updateCatalogueRecord, type Catalogue, type CatalogueFields, type CatalogueRecord } from '../../api/catalogue'
import { useApiRead } from '../../api/useApiRead'

import InlineField from '../../components/InlineField'
import DeleteRecordButton from '../../components/DeleteRecordButton'
import WarrantyList from './WarrantyList'
import { SITE_COLORS, siteColor } from '../../domain/siteColors'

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

const SITE_STATUS_CHOICES = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
]
const SITE_COLOR_CHOICES = [{ value: '', label: 'Automatic' }, ...SITE_COLORS]

/** Convert blank optional location fields to explicit nulls for the catalogue API. */
function textValue(key: TextField['key'], value: string) {
  return key === 'city' || key === 'provinceState' ? value || null : value
}

/** Keep visited catalogues mounted so switching tabs preserves add forms. */
export default function SitesAndLists({ onSaved }: { onSaved: () => void }) {
  const [tab, setTab] = useState<Tab>('sites')
  const [visited, setVisited] = useState<Tab[]>(['sites'])

  return (
    <section className="h-full overflow-y-auto bg-chassis" aria-labelledby="catalogue-title">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-6 px-5 py-6">
        <h1 id="catalogue-title" className="text-2xl font-semibold">Sites and lists</h1>
        <nav aria-label="Catalogues" className="flex gap-5 overflow-x-auto border-b border-rule">
          {CATALOGUE_KEYS.map((key) => (
            <button key={key} type="button" aria-pressed={key === tab}
              onClick={() => {
                setTab(key)
                setVisited((current) => current.includes(key) ? current : [...current, key])
              }}
              className={`shrink-0 border-b-2 pb-2 ${key === tab ? 'border-ink font-semibold' : 'border-transparent text-ink-2'}`}>
              {key === 'warranties' ? 'Warranties' : CATALOGUES[key].title}
            </button>
          ))}
        </nav>
        {visited.map((key) => (
          <div key={key} hidden={key !== tab} className="overflow-hidden rounded-md border border-rule bg-sheet">
            {key === 'warranties'
              ? <WarrantyList onSaved={onSaved} />
              : <CataloguePanel catalogue={key} onSaved={onSaved} />}
          </div>
        ))}
      </div>
    </section>
  )
}

/** Load one catalogue and keep confirmed creates and deletes visible in the list. */
function CataloguePanel({ catalogue, onSaved }: { catalogue: Catalogue; onSaved: () => void }) {
  const [adding, setAdding] = useState(false)
  const [created, setCreated] = useState<CatalogueRecord[]>([])
  const [deleted, setDeleted] = useState<number[]>([])
  const [message, setMessage] = useState('')
  const { state, retry } = useApiRead<CatalogueRecord[]>(cataloguePath(catalogue))
  const { title, item, fields } = CATALOGUES[catalogue]
  const rows = state.phase === 'ready' ? [...state.data, ...created].filter((row) => !deleted.includes(row.id)) : []

  function saved(record: CatalogueRecord) {
    setMessage(`${record.name} saved.`)
    onSaved()
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3 border-b border-rule-2 px-4 py-3">
        <h2 className="font-semibold">{title}</h2>
        <button type="button" className="btn" disabled={adding || state.phase !== 'ready'} onClick={() => setAdding(true)}>
          Add {item}
        </button>
      </div>
      {message && <p className="px-4 py-2 text-ink-2" role="status">{message}</p>}
      {state.phase === 'loading' && <p className="px-4 py-3" role="status">Loading {title.toLowerCase()}…</p>}
      {state.phase === 'error' && (
        <div className="space-y-2 px-4 py-3" role="alert">
          <p>Could not load {title.toLowerCase()}. {state.message}</p>
          <button type="button" className="btn" onClick={retry}>Retry</button>
        </div>
      )}
      {state.phase === 'ready' && (rows.length || adding ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left" aria-label={title}>
            <thead className="bg-chassis/60">
              <tr className="border-b border-rule text-sm text-ink-2">
                {fields.map(({ key, label }) => <th key={key} scope="col" className="px-2 py-2">{label}</th>)}
                {catalogue === 'sites' && <th scope="col" className="px-2 py-2">Status</th>}
                {catalogue === 'sites' && <th scope="col" className="px-2 py-2">Color</th>}
                <th scope="col" className="px-2 py-2 text-right"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {adding && <AddCatalogueRow catalogue={catalogue} onSaved={(record) => {
                setCreated((current) => [...current, record])
                setAdding(false)
                saved(record)
              }} onCancel={() => setAdding(false)} />}
              {rows.map((row) => <CatalogueRow key={row.id} catalogue={catalogue} record={row} onSaved={saved}
                onDeleted={(record) => {
                  setDeleted((current) => [...current, record.id])
                  setMessage(`${record.name} deleted.`)
                  onSaved()
                }} />)}
            </tbody>
          </table>
        </div>
      ) : <p className="px-4 py-3 text-ink-2">No {title.toLowerCase()} yet.</p>)}
    </>
  )
}

/** Edit one field at a time and remove the row after a confirmed API delete. */
function CatalogueRow({ catalogue, record, onSaved, onDeleted }: {
  catalogue: Catalogue
  record: CatalogueRecord
  onSaved: (record: CatalogueRecord) => void
  onDeleted: (record: CatalogueRecord) => void
}) {
  const [savedRecord, setSavedRecord] = useState(record)
  const [editing, setEditing] = useState<keyof CatalogueFields | null>(null)
  const { fields } = CATALOGUES[catalogue]

  async function save(patch: CatalogueFields) {
    const saved = await updateCatalogueRecord(catalogue, record.id, patch)
    setSavedRecord(saved)
    setEditing(null)
    onSaved(saved)
  }

  return (
    <tr className="border-b border-rule-2 align-top">
      {fields.map(({ key, label, max, required }) => (
        <td key={key} className={`px-2 py-2 ${editing === key ? 'min-w-40' : ''}`}>
          <InlineField label={`${label} for ${savedRecord.name}`} value={savedRecord[key] ?? ''} display={savedRecord[key]}
            control={{ kind: 'text', maxLength: max, required }} editing={editing === key}
            disabled={editing !== null} onEdit={() => setEditing(key)} onCancel={() => setEditing(null)}
            onSave={(value) => save({ [key]: textValue(key, value) })} />
        </td>
      ))}
      {catalogue === 'sites' && (
        <td className={`px-2 py-2 ${editing === 'active' ? 'min-w-40' : ''}`}>
          <InlineField label={`Status for ${savedRecord.name}`} value={savedRecord.active ? 'active' : 'inactive'}
            display={savedRecord.active ? 'Active' : 'Inactive'} control={{ kind: 'select', choices: SITE_STATUS_CHOICES }}
            editing={editing === 'active'} disabled={editing !== null} onEdit={() => setEditing('active')}
            onCancel={() => setEditing(null)} onSave={(value) => save({ active: value === 'active' })} />
        </td>
      )}
      {catalogue === 'sites' && (
        <td className={`px-2 py-2 ${editing === 'color' ? 'min-w-44' : ''}`}>
          <InlineField label={`Color for ${savedRecord.name}`} value={savedRecord.color ?? ''}
            display={<span className="inline-flex items-center gap-2">
              <span className="size-3 rounded-sm border border-ink/20" aria-hidden="true"
                style={{ backgroundColor: siteColor(savedRecord.id, savedRecord.color) }} />
              {SITE_COLOR_CHOICES.find((choice) => choice.value === (savedRecord.color ?? ''))?.label ?? savedRecord.color}
            </span>}
            control={{ kind: 'select', choices: savedRecord.color && !SITE_COLORS.some(({ value }) => value === savedRecord.color)
              ? [...SITE_COLOR_CHOICES, { value: savedRecord.color, label: savedRecord.color }]
              : SITE_COLOR_CHOICES }}
            editing={editing === 'color'} disabled={editing !== null} onEdit={() => setEditing('color')}
            onCancel={() => setEditing(null)} onSave={(value) => save({ color: value || null })} />
        </td>
      )}
      <td className="w-12 px-2 py-2 text-right">
        <DeleteRecordButton compact label={`Delete ${savedRecord.name}`} disabled={editing !== null}
          confirmation={`Permanently delete ${savedRecord.name}?${catalogue === 'sites'
            ? ' A site can only be deleted once it has no workstations.'
            : ` Workstations using this ${CATALOGUES[catalogue].item} will have that field cleared.`}`}
          onDelete={async () => {
            await deleteCatalogueRecord(catalogue, record.id)
            onDeleted(savedRecord)
          }} />
      </td>
    </tr>
  )
}

/** Collect the fields for a new catalogue item. */
function AddCatalogueRow({ catalogue, onSaved, onCancel }: {
  catalogue: Catalogue
  onSaved: (record: CatalogueRecord) => void
  onCancel: () => void
}) {
  const formId = useId()
  const [draft, setDraft] = useState<CatalogueFields>({ active: true })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const { item, fields } = CATALOGUES[catalogue]

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const request: CatalogueFields = {}
    for (const { key } of fields) {
      const value = draft[key]?.trim() ?? ''
      if (key === 'city' || key === 'provinceState') request[key] = value || null
      else request[key] = value
    }
    if (catalogue === 'sites') {
      request.active = draft.active
      if (draft.color) request.color = draft.color
    }

    setSaving(true)
    setError(null)
    try {
      onSaved(await createCatalogueRecord(catalogue, request))
    } catch (failure) {
      setError(failure instanceof ApiError ? failure
        : new ApiError(failure instanceof Error ? failure.message : 'Could not save the catalogue entry.'))
    } finally {
      setSaving(false)
    }
  }

  function change<K extends keyof CatalogueFields>(field: K, value: CatalogueFields[K]) {
    setDraft((current) => ({ ...current, [field]: value }))
    if (!error?.field || error.field === field) setError(null)
  }

  return (
    <tr className="border-b border-rule-2 align-top">
      {fields.map(({ key, label, max, required }) => (
        <td key={key} className="px-2 py-2">
          <input form={formId} className="input min-w-24" aria-label={`${label} for new ${item}`}
            value={draft[key] ?? ''} maxLength={max} required={required} disabled={saving}
            aria-invalid={error?.field === key} onChange={(event) => change(key, event.target.value)} />
        </td>
      ))}
      {catalogue === 'sites' && (
        <td className="px-2 py-2">
          <select form={formId} className="input min-w-28" aria-label="Status for new site"
            value={draft.active ? 'active' : 'inactive'} disabled={saving} aria-invalid={error?.field === 'active'}
            onChange={(event) => change('active', event.target.value === 'active')}>
            {SITE_STATUS_CHOICES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </td>
      )}
      {catalogue === 'sites' && (
        <td className="px-2 py-2">
          <select form={formId} className="input min-w-28" aria-label="Color for new site"
            value={draft.color ?? ''} disabled={saving} aria-invalid={error?.field === 'color'}
            onChange={(event) => change('color', event.target.value)}>
            {SITE_COLOR_CHOICES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </td>
      )}
      <td className="px-2 py-2 text-right">
        <form id={formId} onSubmit={submit}>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-sm" disabled={saving} onClick={onCancel}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
          {error && <p className="mt-1 text-left text-review" role="alert">{error.message}</p>}
        </form>
      </td>
    </tr>
  )
}
