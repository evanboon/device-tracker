/* Edit manual workstation fields and submit them through the inventory API. */

import { useState, type FormEvent, type ReactNode } from 'react'
import { ApiError, createWorkstation, updateWorkstation, type ManualFields, type WorkstationOptions, type WorkstationRecord } from '../api'

const TEXT_FIELDS = [
  { key: 'assignedUser', label: 'Assigned user', max: 100 },
  { key: 'location', label: 'Work location', max: 30 },
  { key: 'purchaseOrder', label: 'Purchase order', max: 50 },
] as const

type Draft = {
  serviceTag: string
  siteId: string
  departmentId: string
  status: ManualFields['status']
  assignedUser: string
  location: string
  purchaseOrder: string
  notes: string
}

/**
 * Convert a record into form values, or start a new workstation at the selected site.
 */
function initialDraft(record?: WorkstationRecord, siteId?: number | null): Draft {
  return {
    serviceTag: record?.serviceTag ?? '',
    siteId: String(record?.site.id ?? siteId ?? ''),
    departmentId: String(record?.department?.id ?? ''),
    status: record?.status ?? 'Spare',
    assignedUser: record?.assignedUser ?? '',
    location: record?.location ?? '',
    purchaseOrder: record?.purchaseOrder ?? '',
    notes: record?.notes ?? '',
  }
}

/**
 * Convert form strings to API values. Blank optional values explicitly clear fields.
 */
function manualFields(draft: Draft): ManualFields {
  return {
    siteId: Number(draft.siteId),
    departmentId: draft.departmentId ? Number(draft.departmentId) : null,
    status: draft.status,
    assignedUser: draft.assignedUser.trim() || null,
    location: draft.location.trim() || null,
    purchaseOrder: draft.purchaseOrder.trim() || null,
    notes: draft.notes.trim() || null,
  }
}

/**
 * Compare the draft with what the user opened. Omitted fields keep their stored values.
 * Comparing normalized form values also avoids sending untouched legacy whitespace.
 */
function changedFields(before: ManualFields, after: ManualFields): Partial<ManualFields> {
  return Object.fromEntries(
    (Object.keys(after) as (keyof ManualFields)[])
      .filter((field) => before[field] !== after[field])
      .map((field) => [field, after[field]]),
  )
}

/**
 * Create or edit a workstation. Keep the draft and show backend errors if saving fails.
 */
export default function WorkstationForm({ options, record, siteId, onSaved, onCancel }: {
  options: WorkstationOptions
  record?: WorkstationRecord
  siteId?: number | null
  onSaved: (record: WorkstationRecord) => void
  onCancel: () => void
}) {
  const [draft, setDraft] = useState(() => initialDraft(record, siteId))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const values = manualFields(draft)
  const patch = record ? changedFields(manualFields(initialDraft(record)), values) : null
  // Keep the existing site selectable even if it is inactive. All other
  // inactive sites are excluded because the API rejects new assignments there.
  const eligibleSites = options.sites.filter((site) => site.active || site.id === record?.site.id)

  /**
   * Update a draft field and clear the error associated with its old value.
   */
  function change<K extends keyof Draft>(field: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [field]: value }))
    if (error?.field === field || !error?.field) setError(null)
  }

  /**
   * Save the draft and hand the confirmed record back to the caller for refresh.
   * Confirm retirement because the record will leave views filtered to its old status.
   */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || (patch && Object.keys(patch).length === 0)) return
    if (patch?.status === 'Retired' && !window.confirm('Retire this workstation? Its record and history will be kept.')) return
    setSaving(true)
    setError(null)
    try {
      const saved = record && patch
        ? await updateWorkstation(record.serviceTag, patch)
        : await createWorkstation(draft.serviceTag.trim(), values)
      onSaved(saved)
    } catch (failure) {
      setError(failure instanceof ApiError ? failure
        : new ApiError(failure instanceof Error ? failure.message : 'Could not save the workstation.'))
    } finally {
      setSaving(false)
    }
  }

  /**
   * Show an API field error beside its control while preserving other draft values.
   */
  function field(label: string, key: keyof Draft, control: ReactNode) {
    return (
      <label className="block min-w-0 space-y-1">
        <span className="block font-medium">{label}</span>
        {control}
        {error?.field === key && <span className="block text-sm text-review" role="alert">{error.message}</span>}
      </label>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <fieldset disabled={saving} className="grid min-w-0 gap-3 sm:grid-cols-2">
        {!record && field('Service tag', 'serviceTag', (
          <input className="input" required maxLength={50} value={draft.serviceTag} onChange={(event) => change('serviceTag', event.target.value)} />
        ))}
        {field('Site', 'siteId', (
          <select className="input" required value={draft.siteId} onChange={(event) => change('siteId', event.target.value)}>
            <option value="">Choose a site</option>
            {eligibleSites.map((site) => <option key={site.id} value={site.id}>{site.name}{!site.active && ' (inactive)'}</option>)}
          </select>
        ))}
        {field('Department', 'departmentId', (
          <select className="input" value={draft.departmentId} onChange={(event) => change('departmentId', event.target.value)}>
            <option value="">No department</option>
            {options.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
          </select>
        ))}
        {field('Status', 'status', (
          <select className="input" required value={draft.status} onChange={(event) => {
            const status = options.statuses.find((choice) => choice === event.target.value)
            if (status) change('status', status)
          }}>
            {options.statuses.map((status) => <option key={status}>{status}</option>)}
          </select>
        ))}
        {TEXT_FIELDS.map(({ key, label, max }) => (
          <div key={key}>
            {field(label, key, (
              <input className="input" maxLength={max} value={draft[key]} onChange={(event) => change(key, event.target.value)} />
            ))}
          </div>
        ))}
        <div className="sm:col-span-2">
          {field('Notes', 'notes', (
            <textarea className="input !h-auto py-2" rows={3} value={draft.notes} onChange={(event) => change('notes', event.target.value)} />
          ))}
        </div>
      </fieldset>
      <p className="text-sm text-ink-3">Only Site IT fields can be changed here. Workstation name, model, users from sign-ins, OS and warranty dates are IT populated.</p>
      {error && (!error.field || !Object.hasOwn(draft, error.field)) && <p className="text-review" role="alert">{error.message}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn" disabled={saving} onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn" disabled={saving || (patch !== null && Object.keys(patch).length === 0)}>
          {saving ? 'Saving…' : record ? 'Save changes' : 'Create workstation'}
        </button>
      </div>
    </form>
  )
}
