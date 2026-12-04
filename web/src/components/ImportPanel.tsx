/* Import (FR-10, R11): read the inventory workbook or an exported CSV, check every row before saving,
   show row-level errors, then save through the existing workstation and warranty routes.

   There is no server-side import route yet (API.md, planned route 4), so each row is its own request.
   Rows with errors are skipped. If saving stops partway, rows already saved stay saved. */

import { useState, type ChangeEvent } from 'react'
import { FileSpreadsheet, X } from 'lucide-react'
import {
  createWarranty, createWorkstation, updateWarranty, updateWorkstation, warrantiesPath,
  type ManualFields, type WarrantyRecord, type WorkstationOptions, type WorkstationRecord,
} from '../api'
import { fmtDate } from '../dates'
import { cellDate, readSpreadsheet, type Cell, type Sheet } from '../sheets'
import { Code } from './ui'

type Field = 'serviceTag' | 'assignedUser' | 'purchaseOrder' | 'department' | 'status' | 'location' | 'notes' | 'site' | 'warrantyExpiry'

// Column names accepted for each field, compared without case, spaces or punctuation.
// They cover the workbook's site sheets, its Warranty Data sheet, and this app's CSV export.
const ALIASES: Record<Field, string[]> = {
  serviceTag: ['servicetag'],
  assignedUser: ['user', 'assigneduser', 'assignedto'],
  purchaseOrder: ['poitfilled', 'po', 'ponumber', 'purchaseorder'],
  department: ['department'],
  status: ['status'],
  location: ['location', 'worklocation'],
  notes: ['notes', 'description'],
  site: ['site', 'membercentre', 'membercenter', 'office'],
  warrantyExpiry: ['warrantyexpirydate', 'warrantyexpiry', 'warrantyends'],
}
const MAX: Partial<Record<Field, number>> = { assignedUser: 100, location: 30, purchaseOrder: 50 }
const LABEL: Record<Field, string> = {
  serviceTag: 'Service tag', assignedUser: 'Assigned user', purchaseOrder: 'Purchase order', department: 'Department',
  status: 'Status', location: 'Work location', notes: 'Notes', site: 'Site', warrantyExpiry: 'Warranty expiry',
}

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
const text = (c: Cell | undefined) => (c === null || c === undefined ? '' : String(c).trim())

type Action = 'create' | 'update' | 'unchanged' | 'error'
type PlanRow = {
  id: number
  sheet: string
  row: number
  tag: string
  kind: 'Workstation' | 'Warranty'
  action: Action
  details: string[]
  save?: () => Promise<unknown>
  result?: { ok: true } | { ok: false; message: string }
}
type Plan = { file: string; rows: PlanRow[]; notes: string[] }

/**
 * Turn the sheets into a list of planned changes, checking each row against the live inventory.
 */
function buildPlan(file: string, sheets: Sheet[], existing: WorkstationRecord[], warranties: WarrantyRecord[], options: WorkstationOptions): Plan {
  const rows: PlanRow[] = []
  const notes: string[] = []
  const skipped: string[] = []
  const ignoredBy = new Map<string, string[]>()
  const byTag = new Map(existing.map((w) => [w.serviceTag.toLowerCase(), w]))
  const warrantyByTag = new Map(warranties.map((w) => [w.serviceTag.toLowerCase(), w]))
  const seen = new Map<string, string>()
  const newTags = new Set<string>()
  const statusList = options.statuses.join(', ')

  const findSite = (value: string) => {
    const t = norm(value)
    if (!t) return undefined
    return options.sites.find((s) => norm(s.code) === t || norm(s.name) === t || norm(s.name).replace(/centre$|center$/, '') === t)
  }

  for (const sheet of sheets) {
    const headerAt = sheet.rows.slice(0, 15).findIndex((r) => r.cells.some((c) => norm(c) === 'servicetag'))
    if (headerAt < 0) { skipped.push(sheet.name); continue }
    const header = sheet.rows[headerAt]!.cells.map(norm)
    const col = Object.fromEntries((Object.keys(ALIASES) as Field[]).map((f) => [f, header.findIndex((h) => ALIASES[f].includes(h))])) as Record<Field, number>
    const isWorkstations = col.status >= 0
    if (!isWorkstations && col.warrantyExpiry < 0) { skipped.push(sheet.name); continue }

    if (isWorkstations) {
      const used = new Set(Object.values(col).filter((i) => i >= 0))
      if (col.warrantyExpiry >= 0) used.delete(col.warrantyExpiry)
      const ignored = sheet.rows[headerAt]!.cells.filter((c, i) => text(c) && !used.has(i)).map(text)
      if (ignored.length) ignoredBy.set(ignored.join(', '), [...(ignoredBy.get(ignored.join(', ')) ?? []), sheet.name])
    }
    const sheetSite = findSite(sheet.name)

    for (const r of sheet.rows.slice(headerAt + 1)) {
      const get = (f: Field) => (col[f] >= 0 ? text(r.cells[col[f]]) : '')
      const tag = get('serviceTag')
      const anything = (Object.keys(ALIASES) as Field[]).some((f) => get(f))
      if (!anything) continue
      const base = { id: rows.length, sheet: sheet.name, row: r.number, tag }
      const errors: string[] = []
      if (!tag) { rows.push({ ...base, kind: isWorkstations ? 'Workstation' : 'Warranty', action: 'error', details: ['Service tag is missing.'] }); continue }
      const key = `${isWorkstations ? 'w' : 'y'}:${tag.toLowerCase()}`
      const first = seen.get(key)
      if (first) errors.push(`Service tag appears more than once in this file (first at ${first}).`)
      else seen.set(key, `${sheet.name} row ${r.number}`)

      if (!isWorkstations) {
        // Warranty Data rows: the expiry IT enters on purchase.
        const raw = col.warrantyExpiry >= 0 ? r.cells[col.warrantyExpiry] ?? null : null
        const expiry = cellDate(raw)
        if (!expiry) errors.push(text(raw) ? `Warranty expiry “${text(raw)}” is not a date.` : 'Warranty expiry is missing.')
        if (errors.length) { rows.push({ ...base, kind: 'Warranty', action: 'error', details: errors }); continue }
        const current = warrantyByTag.get(tag.toLowerCase())
        const storedTag = current?.serviceTag ?? byTag.get(tag.toLowerCase())?.serviceTag ?? tag
        const hasWorkstation = byTag.has(tag.toLowerCase()) || newTags.has(tag.toLowerCase())
        const waiting = hasWorkstation ? [] : ['No workstation with this tag yet; the warranty is stored and waits for it.']
        if (current?.warrantyExpiry === expiry) rows.push({ ...base, kind: 'Warranty', action: 'unchanged', details: [`Expiry ${fmtDate(expiry)}`] })
        else if (current) rows.push({ ...base, kind: 'Warranty', action: 'update', details: [`Expiry ${fmtDate(current.warrantyExpiry)} → ${fmtDate(expiry)}`, ...waiting], save: () => updateWarranty(storedTag, expiry!) })
        else rows.push({ ...base, kind: 'Warranty', action: 'create', details: [`Expiry ${fmtDate(expiry)}`, ...waiting], save: () => createWarranty(storedTag, expiry!) })
        continue
      }

      // Workstation rows: only manual (Site IT editable) fields. Blank cells leave stored values alone.
      const current = byTag.get(tag.toLowerCase())
      const siteText = get('site')
      const site = siteText ? findSite(siteText) : sheetSite
      if (!site) errors.push(siteText ? `Site “${siteText}” does not exist.` : `No site: add a Site column or name the sheet after a site code (for example ${options.sites[0]?.code ?? 'KEL'}).`)
      else if (!site.active && site.id !== current?.site.id) errors.push(`Site ${site.name} is inactive.`)

      const statusText = get('status')
      const status = options.statuses.find((s) => s.toLowerCase() === statusText.toLowerCase())
      if (statusText && !status) errors.push(`Status “${statusText}” is not allowed. Use one of: ${statusList}.`)
      if (!statusText && !current) errors.push('Status is required for a new workstation.')

      const deptText = get('department')
      const dept = options.departments.find((d) => d.name.toLowerCase() === deptText.toLowerCase())
      if (deptText && !dept) errors.push(`Department “${deptText}” does not exist. Add it under Sites and lists first.`)

      for (const f of ['assignedUser', 'location', 'purchaseOrder'] as const) {
        if (get(f).length > MAX[f]!) errors.push(`${LABEL[f]} is longer than ${MAX[f]} characters.`)
      }
      if (errors.length) { rows.push({ ...base, kind: 'Workstation', action: 'error', details: errors }); continue }

      const values: Partial<ManualFields> = {}
      if (site) values.siteId = site.id
      if (status) values.status = status
      if (dept) values.departmentId = dept.id
      for (const f of ['assignedUser', 'location', 'purchaseOrder', 'notes'] as const) if (get(f)) values[f] = get(f)

      if (!current) {
        newTags.add(tag.toLowerCase())
        const fields: ManualFields = { siteId: site!.id, status: status!, departmentId: dept?.id ?? null, assignedUser: values.assignedUser ?? null, location: values.location ?? null, purchaseOrder: values.purchaseOrder ?? null, notes: values.notes ?? null }
        rows.push({ ...base, kind: 'Workstation', action: 'create', details: [`New at ${site!.name}, ${status}`], save: () => createWorkstation(tag, fields) })
        continue
      }
      const before: Record<string, { stored: unknown; shown: string | null }> = {
        siteId: { stored: current.site.id, shown: current.site.name },
        status: { stored: current.status, shown: current.status },
        departmentId: { stored: current.department?.id ?? null, shown: current.department?.name ?? null },
        assignedUser: { stored: current.assignedUser, shown: current.assignedUser },
        location: { stored: current.location, shown: current.location },
        purchaseOrder: { stored: current.purchaseOrder, shown: current.purchaseOrder },
        notes: { stored: current.notes, shown: current.notes },
      }
      const after: Record<string, string> = { siteId: site!.name, status: status ?? '', departmentId: dept?.name ?? '' }
      const patch = Object.fromEntries(Object.entries(values).filter(([k, v]) => before[k]!.stored !== v)) as Partial<ManualFields>
      const changes = Object.keys(patch).map((k) => {
        const label = { siteId: 'Site', departmentId: 'Department' }[k] ?? LABEL[k as Field]
        return `${label}: ${before[k]!.shown ?? 'not set'} → ${after[k] || String(patch[k as keyof ManualFields])}`
      })
      if (!changes.length) rows.push({ ...base, tag: current.serviceTag, kind: 'Workstation', action: 'unchanged', details: [] })
      else rows.push({ ...base, tag: current.serviceTag, kind: 'Workstation', action: 'update', details: changes, save: () => updateWorkstation(current.serviceTag, patch) })
    }
  }
  // Workstations first, so a warranty for a new workstation lands after it exists.
  rows.sort((a, b) => (a.kind === b.kind ? a.id - b.id : a.kind === 'Workstation' ? -1 : 1))
  if (skipped.length) notes.push(`Skipped sheets without Service Tag plus Status or warranty columns: ${skipped.join(', ')}.`)
  for (const [columns, names] of ignoredBy) notes.push(`Not imported from ${names.join(', ')} (IT-populated or unknown columns): ${columns}.`)
  if (!rows.length) notes.push('No rows with a service tag were found.')
  return { file, rows, notes }
}

const ACTION_STYLE: Record<Action, string> = {
  create: 'bg-covered-wash text-[#1d6b5c]',
  update: 'bg-petrol-wash text-petrol-deep',
  unchanged: 'bg-chassis text-ink-2',
  error: 'bg-review-wash text-[#a1321f]',
}
const ACTION_LABEL: Record<Action, string> = { create: 'New', update: 'Update', unchanged: 'No change', error: 'Error' }

/**
 * The import panel on the Inventory screen: choose a file, review the checked rows, then save.
 */
export default function ImportPanel({ existing, options, onClose, onImported }: {
  existing: WorkstationRecord[]
  options: WorkstationOptions | undefined
  onClose: () => void
  onImported: () => void
}) {
  const [plan, setPlan] = useState<Plan | null>(null)
  const [phase, setPhase] = useState<'pick' | 'reading' | 'preview' | 'saving' | 'done'>('pick')
  const [error, setError] = useState<string | null>(null)
  const [show, setShow] = useState<'all' | 'changes' | 'error'>('changes')
  const [progress, setProgress] = useState(0)

  async function choose(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !options) return
    setPhase('reading')
    setError(null)
    try {
      const [sheets, warranties] = await Promise.all([
        readSpreadsheet(file),
        fetch(warrantiesPath, { cache: 'no-store' }).then((r) => {
          if (!r.ok) throw new Error('Could not load the warranty list to compare against.')
          return r.json() as Promise<WarrantyRecord[]>
        }),
      ])
      const next = buildPlan(file.name, sheets, existing, warranties, options)
      setPlan(next)
      setShow(next.rows.some((r) => r.action === 'error') ? 'error' : 'changes')
      setPhase('preview')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not read the file.')
      setPhase('pick')
    }
  }

  async function save() {
    if (!plan) return
    const todo = plan.rows.filter((r) => r.save)
    setPhase('saving')
    setProgress(0)
    const results = new Map<number, PlanRow['result']>()
    // One request at a time keeps the order (workstations before their warranties) and the load small.
    for (const row of todo) {
      try {
        await row.save!()
        results.set(row.id, { ok: true })
      } catch (failure) {
        results.set(row.id, { ok: false, message: failure instanceof Error ? failure.message : 'Failed' })
      }
      setProgress((n) => n + 1)
    }
    setPlan({ ...plan, rows: plan.rows.map((r) => (results.has(r.id) ? { ...r, result: results.get(r.id) } : r)) })
    setShow('changes')
    setPhase('done')
    onImported()
  }

  const count = (a: Action) => plan?.rows.filter((r) => r.action === a).length ?? 0
  const toSave = plan?.rows.filter((r) => r.save).length ?? 0
  const failed = plan?.rows.filter((r) => r.result && !r.result.ok).length ?? 0
  const visible = plan?.rows.filter((r) =>
    show === 'all' ? true : show === 'error' ? r.action === 'error' || (r.result && !r.result.ok) : r.action === 'create' || r.action === 'update') ?? []

  return (
    <section className="flex max-h-[60%] flex-none flex-col border-b border-rule" aria-label="Import workstations">
      <div className="flex flex-none items-start justify-between gap-3 px-5 pt-4 pb-2">
        <div>
          <h2 className="text-lg font-semibold">Import workstations</h2>
          {phase === 'pick' || phase === 'reading' ? (
            <p className="mt-1 max-w-[70ch] text-ink-2">
              Choose the inventory workbook (.xlsx) or a CSV from Export. Sheets with Service Tag and Status columns update the
              Site IT fields, and the Warranty Data sheet updates warranty dates. Every row is checked first. Nothing is saved until you confirm.
            </p>
          ) : (
            <p className="mt-1 flex items-center gap-1.5 text-ink-2"><FileSpreadsheet size={14} aria-hidden="true" />{plan?.file}</p>
          )}
        </div>
        <button className="btn btn-quiet btn-sm" onClick={onClose} disabled={phase === 'saving'} aria-label="Close import"><X size={16} /></button>
      </div>

      {(phase === 'pick' || phase === 'reading') && (
        <div className="flex flex-wrap items-center gap-3 px-5 pb-4">
          <label className={`btn ${!options || phase === 'reading' ? 'pointer-events-none opacity-50' : ''}`}>
            <FileSpreadsheet size={15} aria-hidden="true" />{phase === 'reading' ? 'Reading…' : 'Choose file'}
            <input type="file" className="sr-only" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={(e) => void choose(e)} disabled={!options || phase === 'reading'} />
          </label>
          {error && <p className="text-review" role="alert">{error}</p>}
        </div>
      )}

      {plan && phase !== 'pick' && phase !== 'reading' && (
        <>
          <div className="flex flex-none flex-wrap items-center gap-2 px-5 pb-2" role="group" aria-label="Show rows">
            {phase === 'done' ? (
              <p className="mr-2 font-medium" role="status">
                Saved {toSave - failed} of {toSave} row{toSave === 1 ? '' : 's'}{failed ? `; ${failed} failed` : ''}.
              </p>
            ) : (
              (['create', 'update', 'unchanged', 'error'] as const).map((a) => (
                <span key={a} className={`rounded-full px-2.5 py-0.5 text-sm ${ACTION_STYLE[a]}`}>{ACTION_LABEL[a]} <b className="tnum">{count(a)}</b></span>
              ))
            )}
            <span className="ml-auto flex gap-1">
              {(['changes', 'error', 'all'] as const).map((s) => (
                <button key={s} className={`btn btn-sm ${show === s ? '!border-ink-3 !bg-chassis' : 'btn-quiet'}`} aria-pressed={show === s} onClick={() => setShow(s)}>
                  {s === 'changes' ? 'Changes' : s === 'error' ? 'Errors' : 'All rows'}
                </button>
              ))}
            </span>
          </div>
          {plan.notes.length > 0 && (
            <ul className="flex-none px-5 pb-2 text-sm text-ink-3">{plan.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          )}
          <div className="mx-5 min-h-0 flex-1 overflow-auto rounded-md border border-rule">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-chassis text-ink-2">
                <tr>
                  <th scope="col" className="px-3 py-1.5 font-medium">Sheet · row</th>
                  <th scope="col" className="px-3 py-1.5 font-medium">Service tag</th>
                  <th scope="col" className="px-3 py-1.5 font-medium">Type</th>
                  <th scope="col" className="px-3 py-1.5 font-medium">Result</th>
                  <th scope="col" className="px-3 py-1.5 font-medium">Details</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && <tr><td colSpan={5} className="px-3 py-3 text-ink-2">No rows to show.</td></tr>}
                {visible.map((r) => (
                  <tr key={r.id} className="border-t border-rule-2 align-top">
                    <td className="px-3 py-1.5 whitespace-nowrap text-ink-2">{r.sheet} · {r.row}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap"><Code>{r.tag || '—'}</Code></td>
                    <td className="px-3 py-1.5 text-ink-2">{r.kind}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap">
                      {r.result
                        ? <span className={`rounded-full px-2 py-0.5 ${r.result.ok ? ACTION_STYLE.create : ACTION_STYLE.error}`}>{r.result.ok ? 'Saved' : 'Failed'}</span>
                        : <span className={`rounded-full px-2 py-0.5 ${ACTION_STYLE[r.action]}`}>{ACTION_LABEL[r.action]}</span>}
                    </td>
                    <td className="px-3 py-1.5">
                      {r.result && !r.result.ok && <p className="text-[#a1321f]">{r.result.message}</p>}
                      {r.details.map((d) => <p key={d} className={r.action === 'error' ? 'text-[#a1321f]' : ''}>{d}</p>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-none flex-wrap items-center justify-end gap-2 px-5 py-3">
            {phase === 'done' ? (
              <>
                <button className="btn" onClick={() => { setPlan(null); setPhase('pick') }}>Import another file</button>
                <button className="btn" onClick={onClose}>Done</button>
              </>
            ) : (
              <>
                <p className="mr-auto text-sm text-ink-3">
                  {phase === 'saving' ? `Saving ${progress} of ${toSave}…` : 'Rows with errors are skipped. Rows are saved one at a time, so a failure partway leaves earlier rows saved.'}
                </p>
                <button className="btn" disabled={phase === 'saving'} onClick={() => { setPlan(null); setPhase('pick') }}>Choose another file</button>
                <button className="btn border-petrol !bg-petrol text-white hover:!bg-petrol-deep" disabled={phase === 'saving' || toSave === 0} onClick={() => void save()}>
                  {phase === 'saving' ? 'Saving…' : `Import ${toSave} row${toSave === 1 ? '' : 's'}`}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </section>
  )
}
