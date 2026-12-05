/* Workstation detail, inline edits, history, and deletion. */

import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, Pencil, X } from 'lucide-react'
import { deleteWorkstation, updateWorkstation, type HistoryRecord, type WorkstationOptions, type WorkstationPatch, type WorkstationRecord } from '../../api/workstations'
import { useApiRead } from '../../api/useApiRead'
import { fmtDate } from '../../lib/dates'
import InlineField, { type InlineControl } from '../../components/InlineField'
import DeleteRecordButton from '../../components/DeleteRecordButton'
import WorkstationPane from './WorkstationPane'
import WorkstationSystemFields, { Item } from './WorkstationSystemFields'
import { Code, StatusPill } from '../../components/RecordDisplay'

const fieldLabels: Record<string, string> = {
  service_tag: 'Service tag',
  workstation_name: 'Workstation name',
  centre_id: 'Site',
  department_id: 'Department',
  assigned_user: 'Assigned user',
  primary_user: 'Primary user',
  status: 'Status',
  work_location: 'Work location',
  po_number: 'Purchase order',
  notes: 'Notes',
}

/**
 * Load a workstation and its history independently so one failure does not block the other.
 */
export default function WorkstationDetail({ tag, options, onSaved, onDeleted, onClose, position, onStep }: {
  tag: string
  options: WorkstationOptions | undefined
  onSaved: (record: WorkstationRecord) => void
  onDeleted: () => void
  onClose: () => void
  position: string | null
  onStep?: (direction: number) => void
}) {
  const path = `/api/workstations/${encodeURIComponent(tag)}`
  const detail = useApiRead<WorkstationRecord>(path)
  const history = useApiRead<HistoryRecord[]>(`${path}/history`)
  const [editing, setEditing] = useState<string | null>(null)
  const [savedRecord, setSavedRecord] = useState<WorkstationRecord>()

  /**
   * Refresh the record, its audit history, and inventory after a confirmed save.
   */
  async function saveField(patch: WorkstationPatch) {
    const saved = await updateWorkstation(tag, patch)
    setSavedRecord(saved)
    setEditing(null)
    history.retry()
    onSaved(saved)
  }

  useEffect(() => {
    /**
     * Close the detail panel when Escape has not already been handled.
     */
    const onKey = (event: KeyboardEvent) => {
      if (!editing && event.key === 'Escape' && !event.defaultPrevented) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing, onClose])

  return (
    <WorkstationPane label="Workstation details" onDismiss={editing ? undefined : onClose}>
      <div className="flex flex-none items-center gap-1 border-b border-rule-2 py-2 pr-2 pl-5">
        {position && <span className="tnum mr-auto text-sm text-ink-2">{position}</span>}
        {onStep && !editing && (
          <>
            <button className="btn btn-quiet btn-sm" onClick={() => onStep(-1)} aria-label="Previous workstation"><ChevronUp size={16} /></button>
            <button className="btn btn-quiet btn-sm" onClick={() => onStep(1)} aria-label="Next workstation"><ChevronDown size={16} /></button>
          </>
        )}
        <button className="btn btn-quiet btn-sm ml-auto" disabled={Boolean(editing)} onClick={onClose} aria-label="Close details"><X size={16} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {detail.state.phase === 'loading' && <p className="p-5" role="status">Loading workstation {tag}…</p>}
        {detail.state.phase === 'error' && (
          <div className="p-5" role="alert">
            <p>{detail.state.message}</p>
            <button className="btn mt-3" onClick={detail.retry}>Retry details</button>
          </div>
        )}
        {detail.state.phase === 'ready' && (
          <>
            <RecordFields record={savedRecord ?? detail.state.data} options={options}
              editing={editing} onEdit={setEditing} onSave={saveField} />
            <section className="border-t border-rule-2 px-5 py-4">
              <h3 className="font-semibold">History</h3>
              {history.state.phase === 'loading' && <p className="mt-2" role="status">Loading history…</p>}
              {history.state.phase === 'error' && (
                <div className="mt-2" role="alert">
                  <p>{history.state.message}</p>
                  <button className="btn mt-3" onClick={history.retry}>Retry history</button>
                </div>
              )}
              {history.state.phase === 'ready' && <History entries={history.state.data} />}
            </section>
          </>
        )}
      </div>
      {detail.state.phase === 'ready' && (
        <div className="shrink-0 border-t border-rule-2 px-5 py-2">
          <DeleteRecordButton label="Delete Workstation" disabled={Boolean(editing)}
            confirmation={`Permanently delete workstation ${tag}, its history, and its replacement hold? Its warranty record will be kept.`}
            onDelete={async () => {
              await deleteWorkstation(tag)
              onDeleted()
            }} />
        </div>
      )}
    </WorkstationPane>
  )
}

/**
 * Display stored details and keep assigned and system-reported users distinct.
 */
function RecordFields({ record: w, options, editing, onEdit, onSave }: {
  record: WorkstationRecord
  options: WorkstationOptions | undefined
  editing: string | null
  onEdit: (label: string | null) => void
  onSave: (patch: WorkstationPatch) => Promise<void>
}) {
  function editable(label: string, value: string, display: ReactNode,
    patch: (value: string) => WorkstationPatch, control?: InlineControl) {
    return (
      <Item label={label}>
        <InlineField label={label} value={value} display={display} control={control}
          editing={editing === label} disabled={Boolean(editing) || (control?.kind === 'select' && !options)}
          onEdit={() => onEdit(label)} onCancel={() => onEdit(null)} onSave={(value) => onSave(patch(value))}
          confirmSave={label === 'Status' ? (value) => value !== 'Retired'
            || window.confirm('Retire this workstation? Its record and history will be kept.') : undefined} />
      </Item>
    )
  }

  const sites = options?.sites.filter((site) => site.active || site.id === w.site.id) ?? []

  return (
    <>
      <div className="px-5 pt-4 pb-5">
        <h2><Code className="text-2xl leading-tight font-bold break-all">{w.name ?? 'Unnamed workstation'}</Code></h2>
      </div>
      {/* Manual fields use PATCH. System fields are displayed separately. */}
      <section aria-labelledby="site-fields" className="border-t border-rule-2 px-5 py-4">
        <h3 id="site-fields" className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink-2"><Pencil size={13} aria-hidden="true" /> Site IT editable</h3>
        <dl className="grid grid-cols-[minmax(96px,36%)_minmax(0,1fr)] gap-x-3 gap-y-2">
          {editable('Service tag', w.serviceTag, <Code className="font-semibold">{w.serviceTag}</Code>,
            (value) => ({ serviceTag: value }), { kind: 'text', maxLength: 50, required: true })}
          {editable('Status', w.status, <StatusPill status={w.status} />, (value) => ({
            status: options?.statuses.find((status) => status === value) ?? w.status,
          }), { kind: 'select', choices: options?.statuses.map((status) => ({ value: status, label: status })) ?? [] })}
          {editable('Assigned user', w.assignedUser ?? '', w.assignedUser ?? 'Unassigned',
            (value) => ({ assignedUser: value || null }), { kind: 'text', maxLength: 100 })}
          {editable('Site', String(w.site.id), w.site.name, (value) => ({ siteId: Number(value) }), {
            kind: 'select',
            choices: sites.map((site) => ({ value: String(site.id), label: site.active ? site.name : `${site.name} (inactive)` })),
          })}
          {editable('Department', String(w.department?.id ?? ''), w.department?.name,
            (value) => ({ departmentId: value ? Number(value) : null }), {
              kind: 'select',
              choices: [
                { value: '', label: 'No department' },
                ...(options?.departments.map((department) => ({ value: String(department.id), label: department.name })) ?? []),
              ],
            })}
          {editable('Work location', w.location ?? '', w.location, (value) => ({ location: value || null }),
            { kind: 'text', maxLength: 30 })}
          {editable('Purchase order', w.purchaseOrder ?? '', w.purchaseOrder, (value) => ({ purchaseOrder: value || null }),
            { kind: 'text', maxLength: 50 })}
          {editable('Notes', w.notes ?? '', w.notes, (value) => ({ notes: value || null }), { kind: 'multiline' })}
        </dl>
      </section>
      <WorkstationSystemFields record={w} />
    </>
  )
}

/**
 * Render field changes and older snapshots in the order supplied by the API.
 */
function History({ entries }: { entries: HistoryRecord[] }) {
  if (!entries.length) return <p className="mt-2 text-ink-2">No history recorded.</p>
  return (
    <ol className="mt-3 space-y-3 border-l border-rule pl-4">
      {entries.map((entry) => (
        <li key={entry.id}>
          {entry.field === null ? (
            <>
              <p className="font-medium">Previous snapshot</p>
              <p className="text-ink-2">{[
                entry.previousSnapshot?.name,
                entry.previousSnapshot?.primaryUser,
                entry.previousSnapshot?.status,
                entry.previousSnapshot?.location,
              ].filter(Boolean).join(' · ') || 'No values recorded'}</p>
            </>
          ) : (
            <p className="wrap-break-word">
              <span className="font-medium">{fieldLabels[entry.field] ?? entry.field}</span>{' '}
              changed from {entry.oldSiteName ?? entry.oldValue ?? 'not set'} to {entry.newSiteName ?? entry.newValue ?? 'not set'}
            </p>
          )}
          <p className="text-sm text-ink-2">
            <time dateTime={entry.changedAt}>{fmtDate(entry.changedAt)} {entry.changedAt.slice(11, 19)}</time>
            {entry.actor && ` · ${entry.actor}`}{entry.source && ` · ${entry.source}`}
          </p>
        </li>
      ))}
    </ol>
  )
}
