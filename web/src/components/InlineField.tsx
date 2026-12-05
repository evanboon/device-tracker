/* Shared inline editors for record values. */

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { Check, X } from 'lucide-react'

export type InlineControl =
  | { kind: 'text'; maxLength: number; required?: boolean }
  | { kind: 'multiline' }
  | { kind: 'date' }
  | { kind: 'select'; choices: { value: string; label: string }[] }

const inlineActionClass = 'inline-grid size-7 shrink-0 place-items-center rounded text-ink-3 hover:enabled:bg-petrol-wash hover:enabled:text-petrol-deep disabled:opacity-40'

/** Open a value in place. Enter saves, Escape or an outside click cancels. */
export default function InlineField({ label, value, display, control, editing, disabled, onEdit, onCancel, onSave, confirmSave }: {
  label: string
  value: string
  display: ReactNode
  control?: InlineControl
  editing: boolean
  disabled?: boolean
  confirmSave?: (value: string) => boolean
  onEdit: () => void
  onCancel: () => void
  onSave: (value: string) => Promise<void>
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const restoreFocus = useRef(false)
  const [draft, setDraft] = useState(value)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const normalized = draft.trim()
  const unchanged = normalized === value.trim()

  useEffect(() => {
    if (!editing && restoreFocus.current) {
      restoreFocus.current = false
      trigger.current?.focus()
    }
  }, [editing])

  useEffect(() => {
    if (!editing || saving) return

    function cancelOutside(event: PointerEvent) {
      if (!(event.target instanceof Node) || form.current?.contains(event.target)) return
      restoreFocus.current = false
      onCancel()
    }

    document.addEventListener('pointerdown', cancelOutside, true)
    return () => document.removeEventListener('pointerdown', cancelOutside, true)
  }, [editing, saving, onCancel])

  /** Close unchanged drafts locally and send changed values to the caller. */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    if (unchanged) {
      onCancel()
      return
    }
    if (confirmSave && !confirmSave(normalized)) return

    setSaving(true)
    setError('')
    try {
      await onSave(normalized)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the change.')
    } finally {
      setSaving(false)
    }
  }

  if (!editing) {
    return (
      <button ref={trigger} type="button" aria-label={`Edit ${label}: ${typeof display === 'string' ? display : value || 'Not set'}`}
        disabled={disabled} onClick={() => {
          setDraft(value)
          setError('')
          restoreFocus.current = true
          onEdit()
        }}
        className="block w-full rounded text-left wrap-break-word whitespace-pre-wrap hover:enabled:bg-petrol-wash">
        {display ?? <span className="text-ink-3">Not set</span>}
      </button>
    )
  }

  const inputProps = {
    'aria-label': label,
    'aria-invalid': Boolean(error),
    className: 'input !h-7 min-w-0 flex-1 !px-1.5',
    autoFocus: true,
    disabled: saving,
    value: draft,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      setDraft(event.target.value)
      setError('')
    },
  }

  return (
    <form ref={form} className="min-w-0" noValidate={unchanged} onSubmit={submit} onKeyDown={(event) => {
      if (event.nativeEvent.isComposing) return
      if (event.key === 'Escape') {
        event.preventDefault()
        if (!saving) onCancel()
      } else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)
        && !(event.shiftKey && event.target instanceof HTMLTextAreaElement)) {
        event.preventDefault()
        event.currentTarget.requestSubmit()
      }
    }}>
      <div className="flex items-start gap-1">
        {control?.kind === 'select' ? (
          <select {...inputProps}>
            {control.choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          </select>
        ) : control?.kind === 'multiline' ? (
          <textarea {...inputProps} className="input !h-auto min-w-0 flex-1 !px-1.5 py-1" rows={2} />
        ) : control?.kind === 'date' ? (
          <input {...inputProps} type="date" min="0001-01-01" max="9999-12-31" required />
        ) : (
          <input {...inputProps} maxLength={control?.maxLength} required={control?.required} />
        )}
        <button type="submit" className={inlineActionClass} aria-label={`Save ${label}`}
          disabled={saving}><Check size={14} aria-hidden="true" /></button>
        <button type="button" className={inlineActionClass} aria-label={`Cancel editing ${label}`}
          disabled={saving} onClick={onCancel}><X size={14} aria-hidden="true" /></button>
      </div>
      {saving && <p className="text-sm text-ink-2" role="status">Saving…</p>}
      {error && <p className="text-sm text-review" role="alert">{error}</p>}
    </form>
  )
}
