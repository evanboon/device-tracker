/* Browse and maintain warranty dates by serial number. */

import { useState, type FormEvent } from 'react'
import { ApiError, createWarranty, updateWarranty, useApiRead, warrantiesPath, type WarrantyRecord } from '../api'
import { fmtDate } from '../dates'
import { Code } from './ui'

/**
 * Load all warranties, including those entered before a workstation exists.
 */
export default function WarrantyList({ onSaved, onEditingChange }: {
  onSaved: () => void
  onEditingChange: (editing: boolean) => void
}) {
  const { state, retry } = useApiRead<WarrantyRecord[]>(warrantiesPath)
  const [editor, setEditor] = useState<WarrantyRecord | null>()
  const [message, setMessage] = useState('')

  /**
   * Open a create or edit form and keep its draft on the active tab.
   */
  function openEditor(record: WarrantyRecord | null) {
    setMessage('')
    setEditor(record)
    onEditingChange(true)
  }

  /**
   * Close the form and unlock the catalogue tabs.
   */
  function closeEditor() {
    setEditor(undefined)
    onEditingChange(false)
  }

  /**
   * Refresh the list and any inventory records joined to the saved warranty.
   */
  function saved(record: WarrantyRecord) {
    setMessage(`Warranty for ${record.serviceTag} saved.`)
    closeEditor()
    retry()
    onSaved()
  }

  return (
    <>
      <div className="my-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Warranties</h2>
        <button type="button" className="btn" disabled={editor !== undefined} onClick={() => openEditor(null)}>Add warranty</button>
      </div>
      {message && <p className="mb-3 text-ink-2" role="status">{message}</p>}
      {editor !== undefined && <WarrantyForm record={editor} onSaved={saved} onCancel={closeEditor} />}
      {state.phase === 'loading' && <p role="status">Loading warranties…</p>}
      {state.phase === 'error' && (
        <div className="space-y-2" role="alert">
          <p>Could not load warranties. {state.message}</p>
          <button type="button" className="btn" onClick={retry}>Retry</button>
        </div>
      )}
      {state.phase === 'ready' && (state.data.length === 0
        ? <p className="text-ink-2">No warranties yet.</p>
        : (
          <table className="w-full text-left" aria-label="Warranties">
            <thead>
              <tr className="border-b border-rule text-sm text-ink-2">
                <th scope="col" className="px-2 py-2">Serial number</th>
                <th scope="col" className="px-2 py-2">Warranty date</th>
              </tr>
            </thead>
            <tbody>
              {state.data.map((record) => (
                <tr key={record.serviceTag} className="border-b border-rule-2">
                  <td className="px-2 py-2 break-all"><Code>{record.serviceTag}</Code></td>
                  <td className="px-2 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>{fmtDate(record.warrantyExpiry)}</span>
                      <button type="button" className="btn btn-sm" disabled={editor !== undefined}
                        aria-label={`Edit warranty for ${record.serviceTag}`} onClick={() => openEditor(record)}>Edit</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
    </>
  )
}

/**
 * Enter a serial number and expiry, or correct the expiry of an existing serial.
 * Use the date input's calendar string directly so time zones cannot shift it.
 */
function WarrantyForm({ record, onSaved, onCancel }: {
  record: WarrantyRecord | null
  onSaved: (record: WarrantyRecord) => void
  onCancel: () => void
}) {
  const [tag, setTag] = useState(record?.serviceTag ?? '')
  const [expiry, setExpiry] = useState(record?.warrantyExpiry ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const canSave = Boolean(tag.trim() && expiry && expiry !== record?.warrantyExpiry)

  /**
   * Submit the purchase entry and preserve the draft if the API rejects it.
   */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || !canSave) return
    setSaving(true)
    setError(null)
    try {
      const saved = record ? await updateWarranty(record.serviceTag, expiry) : await createWarranty(tag.trim(), expiry)
      onSaved(saved)
    } catch (failure) {
      setError(failure instanceof ApiError ? failure
        : new ApiError(failure instanceof Error ? failure.message : 'Could not save the warranty.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="mb-5 rounded-md border border-rule p-4">
      <h3 className="mb-3 font-semibold">{record ? 'Edit warranty' : 'Add warranty'}</h3>
      <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2" disabled={saving}>
        <label className="block min-w-0 space-y-1">
          <span className="block font-medium">Serial number</span>
          <input className="input" value={tag} maxLength={50} required readOnly={record !== null}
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
        <button type="submit" className="btn" disabled={saving || !canSave}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  )
}
