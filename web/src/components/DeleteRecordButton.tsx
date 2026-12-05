/* Delete controls with confirmation and request feedback. */

import { useState } from 'react'
import { Trash2 } from 'lucide-react'

/** Confirm permanent deletion and surface any API error beside the action. */
export default function DeleteRecordButton({ label, confirmation, onDelete, compact = false, disabled = false }: {
  label: string
  confirmation: string
  onDelete: () => Promise<void>
  compact?: boolean
  disabled?: boolean
}) {
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')

  async function remove() {
    if (disabled || deleting || !window.confirm(confirmation)) return
    setError('')
    setDeleting(true)
    try {
      await onDelete()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not delete the record.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <button type="button" className={compact
        ? 'inline-grid size-7 place-items-center rounded text-ink-3 hover:enabled:bg-review-wash hover:enabled:text-review disabled:opacity-40'
        : 'btn btn-quiet text-review'}
        title={compact ? label : undefined} aria-label={label} aria-busy={deleting} disabled={disabled || deleting}
        onClick={() => void remove()}>
        {compact ? <Trash2 size={14} aria-hidden="true" /> : deleting ? 'Deleting…' : label}
      </button>
      {error && <p className="mt-1 max-w-52 text-left text-sm text-review" role="alert">{error}</p>}
    </>
  )
}
