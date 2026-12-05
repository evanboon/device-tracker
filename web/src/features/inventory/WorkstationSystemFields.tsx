/* Read-only workstation fields and lifecycle date labels. */

import { useId, type ReactNode } from 'react'
import { Lock } from 'lucide-react'
import type { WorkstationRecord } from '../../api/workstations'
import { fmtDate, toISO } from '../../lib/dates'

/** Display stored system fields, or blank values for a new workstation draft. */
export default function WorkstationSystemFields({ record: w }: { record?: WorkstationRecord }) {
  const headingId = useId()

  return (
    <section aria-labelledby={headingId} className="border-t border-system/20 bg-system-wash px-5 py-4">
      <h3 id={headingId} className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-system"><Lock size={13} aria-hidden="true" /> IT populated · read-only</h3>
      <dl className="grid grid-cols-[136px_minmax(0,1fr)] gap-x-3 gap-y-2">
        <Item label="Workstation name">{w ? w.name : ''}</Item>
        <Item label="Primary user">{w ? w.primaryUser ?? 'Not reported' : ''}</Item>
        <Item label="Model">{w ? w.model && `${w.model.manufacturer} ${w.model.name}` : ''}</Item>
        <Item label="Operating system">{w ? w.osVersion : ''}</Item>
        <Item label="Last imaged">{w ? fmtDate(w.lastImagedDate) : ''}</Item>
        <Item label="Last sign-in">{w ? fmtDate(w.lastLoginDate) : ''}</Item>
        <Item label="Warranty ends">{w ? <><DateFlag iso={w.warranty?.expiry ?? null} past="lapsed" />{w.warranty?.manuallyPopulated && <span className="text-ink-2"> (manual entry)</span>}</> : ''}</Item>
        <Item label="Replacement eligible">{w ? (w.replacementException ? fmtDate(w.warranty?.eligibleDate ?? null) : <DateFlag iso={w.warranty?.eligibleDate ?? null} past="replace" />) : ''}</Item>
        {w?.replacementException && (
          <Item label="Replacement hold">{w.replacementException.reason}{w.replacementException.addedBy && <span className="text-ink-2"> · {w.replacementException.addedBy}</span>}</Item>
        )}
      </dl>
    </section>
  )
}

/**
 * Render a label and value with a placeholder when the value is absent.
 */
export function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-ink-2">{label}</dt>
      <dd className="min-w-0 wrap-break-word whitespace-pre-wrap">{children ?? <span className="text-ink-3">Not set</span>}</dd>
    </>
  )
}

/**
 * Highlight expired warranty dates and current replacement eligibility.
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
