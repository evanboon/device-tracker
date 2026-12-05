/* New workstation draft, validation, and create request. */

import { useState, type FormEvent, type ReactNode } from 'react'
import { Pencil, X } from 'lucide-react'
import { ApiError } from '../../api/client'
import { createWorkstation, type ManualFields, type WorkstationOptions, type WorkstationRecord } from '../../api/workstations'
import WorkstationPane from './WorkstationPane'
import WorkstationSystemFields from './WorkstationSystemFields'

const TEXT_FIELDS = {
  assignedUser: { key: 'assignedUser', label: 'Assigned user', max: 100 },
  location: { key: 'location', label: 'Work location', max: 30 },
  purchaseOrder: { key: 'purchaseOrder', label: 'Purchase order', max: 50 },
} as const

type Draft = {
  serviceTag: string
  siteId: string
  departmentId: string
  status: ManualFields['status'] | ''
  assignedUser: string
  location: string
  purchaseOrder: string
  notes: string
}

/**
 * Start with an empty workstation draft.
 */
function initialDraft(): Draft {
  return {
    serviceTag: '',
    siteId: '',
    departmentId: '',
    status: '',
    assignedUser: '',
    location: '',
    purchaseOrder: '',
    notes: '',
  }
}

/**
 * Convert form strings to API values. Blank optional values are sent as null.
 */
function manualFields(draft: Draft, status: ManualFields['status']): ManualFields {
  return {
    siteId: Number(draft.siteId),
    departmentId: draft.departmentId ? Number(draft.departmentId) : null,
    status,
    assignedUser: draft.assignedUser.trim() || null,
    location: draft.location.trim() || null,
    purchaseOrder: draft.purchaseOrder.trim() || null,
    notes: draft.notes.trim() || null,
  }
}

/** Collect manual fields and create the record only when the form is submitted. */
export default function AddWorkstationPane({ options, onSaved, onCancel }: {
  options: WorkstationOptions
  onSaved: (record: WorkstationRecord) => void
  onCancel: () => void
}) {
  const [draft, setDraft] = useState(initialDraft)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const eligibleSites = options.sites.filter((site) => site.active)

  /**
   * Update a draft field and clear the error associated with its old value.
   */
  function change<K extends keyof Draft>(field: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [field]: value }))
    if (error?.field === field || !error?.field) setError(null)
  }

  /**
   * Save the draft and hand the confirmed record back to the caller for refresh.
   */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || !draft.status) return
    setSaving(true)
    setError(null)
    try {
      onSaved(await createWorkstation(draft.serviceTag.trim(), manualFields(draft, draft.status)))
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
      <label className="grid min-w-0 grid-cols-[minmax(96px,36%)_minmax(0,1fr)] items-start gap-x-3">
        <span className="pt-1.5 text-ink-2">{label}</span>
        <span className="min-w-0">
          {control}
          {error?.field === key && <span className="mt-1 block text-sm text-review" role="alert">{error.message}</span>}
        </span>
      </label>
    )
  }

  function textField({ key, label, max }: (typeof TEXT_FIELDS)[keyof typeof TEXT_FIELDS]) {
    return field(label, key, <input className="input !h-8" maxLength={max}
      value={draft[key]} onChange={(event) => change(key, event.target.value)} />)
  }

  return (
    <WorkstationPane label="Add workstation" onDismiss={saving ? undefined : onCancel}>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault()
          if (!saving) onCancel()
        }
      }}>
        <div className="flex shrink-0 items-center justify-end border-b border-rule-2 py-2 pr-2">
          <button type="button" className="btn btn-quiet btn-sm" disabled={saving} onClick={onCancel}
            aria-label="Close add workstation"><X size={16} aria-hidden="true" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <h2 className="px-5 pt-4 pb-5 text-2xl font-semibold">Add workstation</h2>
          <section className="border-t border-rule-2 px-5 py-4" aria-labelledby="new-site-fields">
            <h3 id="new-site-fields" className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-ink-2">
              <Pencil size={13} aria-hidden="true" /> Site IT editable
            </h3>
            <fieldset disabled={saving} className="grid min-w-0 gap-2">
              {field('Service tag', 'serviceTag', (
                <input className="input !h-8" autoFocus required maxLength={50} value={draft.serviceTag}
                  onChange={(event) => change('serviceTag', event.target.value)} />
              ))}
              {field('Status', 'status', (
                <select className="input !h-8" required value={draft.status} onChange={(event) => {
                  change('status', options.statuses.find((choice) => choice === event.target.value) ?? '')
                }}>
                  <option value="">Choose a status</option>
                  {options.statuses.map((status) => <option key={status}>{status}</option>)}
                </select>
              ))}
              {textField(TEXT_FIELDS.assignedUser)}
              {field('Site', 'siteId', (
                <select className="input !h-8" required value={draft.siteId} onChange={(event) => change('siteId', event.target.value)}>
                  <option value="">Choose a site</option>
                  {eligibleSites.map((site) => <option key={site.id} value={site.id}>{site.name}</option>)}
                </select>
              ))}
              {field('Department', 'departmentId', (
                <select className="input !h-8" value={draft.departmentId} onChange={(event) => change('departmentId', event.target.value)}>
                  <option value="">No department</option>
                  {options.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
                </select>
              ))}
              {textField(TEXT_FIELDS.location)}
              {textField(TEXT_FIELDS.purchaseOrder)}
              {field('Notes', 'notes', (
                <textarea className="input !h-auto py-1.5" rows={2} value={draft.notes}
                  onChange={(event) => change('notes', event.target.value)} />
              ))}
            </fieldset>
            {error && (!error.field || !Object.hasOwn(draft, error.field)) && <p className="mt-2 text-review" role="alert">{error.message}</p>}
          </section>
          <WorkstationSystemFields />
        </div>
        <div className="flex shrink-0 justify-end gap-2 border-t border-rule-2 px-5 py-3">
          <button type="button" className="btn" disabled={saving} onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save workstation'}</button>
        </div>
      </form>
    </WorkstationPane>
  )
}
