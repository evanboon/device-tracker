/* Read one workstation and its history by service tag. */

import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, Lock, Pencil, X } from 'lucide-react'
import { useApiRead, type HistoryRecord, type WorkstationOptions, type WorkstationRecord } from '../api'
import { fmtDate, toISO } from '../dates'
import { Code, StatusPill } from './ui'
import WorkstationForm from './WorkstationForm'

const fieldLabels: Record<string, string> = {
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
export default function Detail({ tag, options, onSaved, onClose, position, onStep }: {
  tag: string
  options: WorkstationOptions | undefined
  onSaved: () => void
  onClose: () => void
  position: string | null
  onStep?: (direction: number) => void
}) {
  const path = `/api/workstations/${encodeURIComponent(tag)}`
  const detail = useApiRead<WorkstationRecord>(path)
  const history = useApiRead<HistoryRecord[]>(`${path}/history`)
  const [editing, setEditing] = useState(false)

  /**
   * Refresh the record, its audit history, and inventory after a confirmed save.
   */
  function refreshAfterSave() {
    setEditing(false)
    detail.retry()
    history.retry()
    onSaved()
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
    <>
      <div className="fixed inset-0 z-30 bg-ink/30 xl:hidden" onClick={editing ? undefined : onClose} />
      <aside aria-label="Workstation details" className="sheet-in fixed inset-y-0 right-0 z-40 flex w-full max-w-[440px] flex-col border-l border-rule bg-sheet xl:static xl:z-auto xl:w-[420px] xl:flex-none">
        <div className="flex flex-none items-center gap-1 border-b border-rule-2 py-2 pr-2 pl-5">
          {position && <span className="tnum mr-auto text-sm text-ink-2">{position}</span>}
          {onStep && !editing && (
            <>
              <button className="btn btn-quiet btn-sm" onClick={() => onStep(-1)} aria-label="Previous workstation"><ChevronUp size={16} /></button>
              <button className="btn btn-quiet btn-sm" onClick={() => onStep(1)} aria-label="Next workstation"><ChevronDown size={16} /></button>
            </>
          )}
          <button className="btn btn-quiet btn-sm ml-auto" disabled={editing} onClick={onClose} aria-label="Close details"><X size={16} /></button>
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
              <RecordFields record={detail.state.data} />
              <section className="border-t border-rule-2 px-5 py-4">
                {editing && options ? (
                  <>
                    <h3 className="mb-3 font-semibold">Edit workstation</h3>
                    <WorkstationForm options={options} record={detail.state.data} onSaved={refreshAfterSave} onCancel={() => setEditing(false)} />
                  </>
                ) : (
                  <button type="button" className="btn" disabled={!options} onClick={() => setEditing(true)}>Edit workstation</button>
                )}
              </section>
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
      </aside>
    </>
  )
}

/**
 * Display stored details and keep assigned and system-reported users distinct.
 */
function RecordFields({ record: w }: { record: WorkstationRecord }) {
  return (
    <>
      <div className="px-5 pt-4 pb-5">
        <h2><Code className="text-2xl leading-tight font-bold break-all">{w.name ?? 'Unnamed workstation'}</Code></h2>
        <p className="mt-0.5 text-ink-2">Service tag <Code className="font-semibold text-ink">{w.serviceTag}</Code></p>
      </div>
      {/* Two groups, like the workbook: Site IT keeps the first up to date; integrations and
          calculations fill the second, which the API rejects edits to (FR-03, R6). */}
      <section aria-labelledby="site-fields" className="border-t border-rule-2 px-5 py-4">
        <h3 id="site-fields" className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink-2"><Pencil size={13} aria-hidden="true" /> Site IT editable</h3>
        <dl className="grid grid-cols-[136px_minmax(0,1fr)] gap-x-3 gap-y-2">
          <Item label="Status"><StatusPill status={w.status} /></Item>
          <Item label="Assigned user">{w.assignedUser ?? 'Unassigned'}</Item>
          <Item label="Site">{w.site.name}</Item>
          <Item label="Department">{w.department?.name}</Item>
          <Item label="Work location">{w.location}</Item>
          <Item label="Purchase order">{w.purchaseOrder}</Item>
          <Item label="Notes">{w.notes}</Item>
        </dl>
      </section>
      <section aria-labelledby="system-fields" className="border-t border-system/20 bg-system-wash px-5 py-4">
        <h3 id="system-fields" className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-system"><Lock size={13} aria-hidden="true" /> IT populated · read-only</h3>
        <dl className="grid grid-cols-[136px_minmax(0,1fr)] gap-x-3 gap-y-2">
          <Item label="Workstation name">{w.name}</Item>
          <Item label="Primary user">{w.primaryUser ?? 'Not reported'}</Item>
          <Item label="Model">{w.model && `${w.model.manufacturer} ${w.model.name}`}</Item>
          <Item label="Operating system">{w.osVersion}</Item>
          <Item label="Last imaged">{fmtDate(w.lastImagedDate)}</Item>
          <Item label="Last sign-in">{fmtDate(w.lastLoginDate)}</Item>
          <Item label="Warranty ends"><DateFlag iso={w.warranty?.expiry ?? null} past="lapsed" />{w.warranty?.manuallyPopulated && <span className="text-ink-2"> (manual entry)</span>}</Item>
          <Item label="Replacement eligible">{w.replacementException ? fmtDate(w.warranty?.eligibleDate ?? null) : <DateFlag iso={w.warranty?.eligibleDate ?? null} past="replace" />}</Item>
          {w.replacementException && (
            <Item label="Replacement hold">{w.replacementException.reason}{w.replacementException.addedBy && <span className="text-ink-2"> · {w.replacementException.addedBy}</span>}</Item>
          )}
        </dl>
      </section>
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

/**
 * Render a label and value with a placeholder when the value is absent.
 */
function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-ink-2">{label}</dt>
      <dd className="min-w-0 wrap-break-word whitespace-pre-wrap">{children ?? <span className="text-ink-3">Not set</span>}</dd>
    </>
  )
}

/**
 * Show a date, highlighted when it has passed, like the workbook's date formatting.
 * A missing warranty date reads "Call service desk", as in the workbook.
 */
function DateFlag({ iso, past }: { iso: string | null; past: 'lapsed' | 'replace' }) {
  if (!iso) return <span className="text-ink-2">Not set · call service desk</span>
  if (iso.slice(0, 10) >= toISO(new Date())) return <>{fmtDate(iso)}</>
  return (
    <span className={`rounded px-1.5 py-0.5 font-medium ${past === 'lapsed' ? 'bg-lapsed-wash text-lapsed-ink' : 'bg-replace-wash text-replace'}`}>
      {fmtDate(iso)} · {past === 'lapsed' ? 'expired' : 'eligible now'}
    </span>
  )
}
