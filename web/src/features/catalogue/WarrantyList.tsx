/* Browse and maintain warranty dates by serial number. */

import { useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import { createWarranty, deleteWarranty, updateWarranty, warrantiesPath, type WarrantyRecord } from '../../api/warranties'
import { useApiRead } from '../../api/useApiRead'
import { fmtDate } from '../../lib/dates'
import InlineField from '../../components/InlineField'
import DeleteRecordButton from '../../components/DeleteRecordButton'
import { Code } from '../../components/RecordDisplay'

/**
 * Load all warranties, including those entered before a workstation exists.
 */
export default function WarrantyList({ onSaved }: { onSaved: () => void }) {
  const { state, retry } = useApiRead<WarrantyRecord[]>(warrantiesPath)
  const [adding, setAdding] = useState(false)
  const [created, setCreated] = useState<WarrantyRecord[]>([])
  const [deleted, setDeleted] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const rows = state.phase === 'ready'
    ? [...new Map([...state.data, ...created].map((record) => [record.serviceTag, record])).values()]
      .filter((record) => !deleted.includes(record.serviceTag))
    : []

  function saved(record: WarrantyRecord) {
    setMessage(`Warranty for ${record.serviceTag} saved.`)
    onSaved()
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3 border-b border-rule-2 px-4 py-3">
        <h2 className="font-semibold">Warranties</h2>
        <button type="button" className="btn" disabled={adding || state.phase !== 'ready'} onClick={() => setAdding(true)}>Add warranty</button>
      </div>
      {message && <p className="px-4 py-2 text-ink-2" role="status">{message}</p>}
      {adding && <WarrantyForm onSaved={(record) => {
        setCreated((current) => [...current.filter((item) => item.serviceTag !== record.serviceTag), record])
        setDeleted((current) => current.filter((tag) => tag !== record.serviceTag))
        setAdding(false)
        saved(record)
      }} onCancel={() => setAdding(false)} />}
      {state.phase === 'loading' && <p className="px-4 py-3" role="status">Loading warranties…</p>}
      {state.phase === 'error' && (
        <div className="space-y-2 px-4 py-3" role="alert">
          <p>Could not load warranties. {state.message}</p>
          <button type="button" className="btn" onClick={retry}>Retry</button>
        </div>
      )}
      {state.phase === 'ready' && (rows.length === 0
        ? <p className="px-4 py-3 text-ink-2">No warranties yet.</p>
        : (
          <div className="overflow-x-auto">
            <table className="w-full text-left" aria-label="Warranties">
              <thead className="bg-chassis/60">
                <tr className="border-b border-rule text-sm text-ink-2">
                  <th scope="col" className="px-2 py-2">Serial number</th>
                  <th scope="col" className="px-2 py-2">Warranty date</th>
                  <th scope="col" className="px-2 py-2"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((record) => (
                  <WarrantyRow key={record.serviceTag} record={record} onSaved={saved} onDeleted={() => {
                    setDeleted((current) => [...current, record.serviceTag])
                    setMessage(`Warranty for ${record.serviceTag} deleted.`)
                    onSaved()
                  }} />
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </>
  )
}

/**
 * Enter a serial number and expiry for a new warranty.
 * Use the date input's calendar string directly so time zones cannot shift it.
 */
function WarrantyForm({ onSaved, onCancel }: {
  onSaved: (record: WarrantyRecord) => void
  onCancel: () => void
}) {
  const [tag, setTag] = useState('')
  const [expiry, setExpiry] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const canSave = Boolean(tag.trim() && expiry)

  /**
   * Submit the purchase entry and preserve the draft if the API rejects it.
   */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || !canSave) return
    setSaving(true)
    setError(null)
    try {
      const saved = await createWarranty(tag.trim(), expiry)
      onSaved(saved)
    } catch (failure) {
      setError(failure instanceof ApiError ? failure
        : new ApiError(failure instanceof Error ? failure.message : 'Could not save the warranty.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="m-4 rounded-md border border-rule p-4">
      <h3 className="mb-3 font-semibold">Add warranty</h3>
      <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2" disabled={saving}>
        <label className="block min-w-0 space-y-1">
          <span className="block font-medium">Serial number</span>
          <input className="input" value={tag} maxLength={50} required
            aria-invalid={error?.field === 'serviceTag'} onChange={(event) => {
              setTag(event.target.value)
              if (!error?.field || error.field === 'serviceTag') setError(null)
            }} />
          {error?.field === 'serviceTag' && <span className="block text-review" role="alert">{error.message}</span>}
        </label>
        <label className="block min-w-0 space-y-1">
          <span className="block font-medium">Warranty date</span>
          <input className="input" type="date" value={expiry} min="0001-01-01" max="9999-12-31" required
            aria-invalid={error?.field === 'warrantyExpiry'} onChange={(event) => {
              setExpiry(event.target.value)
              if (!error?.field || error.field === 'warrantyExpiry') setError(null)
            }} />
          {error?.field === 'warrantyExpiry' && <span className="block text-review" role="alert">{error.message}</span>}
        </label>
      </fieldset>
      {error && error.field !== 'serviceTag' && error.field !== 'warrantyExpiry'
        && <p className="mt-2 text-review" role="alert">{error.message}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn" disabled={saving} onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving || !canSave}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  )
}

/** Show a warranty by serial number and edit its expiry as a calendar date. */
function WarrantyRow({ record, onSaved, onDeleted }: {
  record: WarrantyRecord
  onSaved: (record: WarrantyRecord) => void
  onDeleted: () => void
}) {
  const [savedExpiry, setSavedExpiry] = useState(record.warrantyExpiry)
  const [editing, setEditing] = useState(false)

  async function save(expiry: string) {
    const saved = await updateWarranty(record.serviceTag, expiry)
    setSavedExpiry(saved.warrantyExpiry)
    setEditing(false)
    onSaved(saved)
  }

  return (
    <tr className="border-b border-rule-2">
      <td className="px-2 py-2 break-all"><Code>{record.serviceTag}</Code></td>
      <td className={`px-2 py-2 ${editing ? 'min-w-48' : ''}`}>
        <InlineField label={`Warranty date for ${record.serviceTag}`} value={savedExpiry ?? ''} display={fmtDate(savedExpiry)}
          control={{ kind: 'date' }} editing={editing} onEdit={() => setEditing(true)}
          onCancel={() => setEditing(false)} onSave={save} />
      </td>
      <td className="w-12 px-2 py-2 text-right">
        <DeleteRecordButton compact label={`Delete warranty for ${record.serviceTag}`} disabled={editing}
          confirmation={`Permanently delete the warranty for ${record.serviceTag}? The workstation will be kept.`}
          onDelete={async () => {
            await deleteWarranty(record.serviceTag)
            onDeleted()
          }} />
      </td>
    </tr>
  )
}
