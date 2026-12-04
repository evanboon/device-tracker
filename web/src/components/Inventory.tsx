/* List live workstations and apply the inventory view to the returned records. */

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Download, Search, SlidersHorizontal, Sparkles, Upload, X } from 'lucide-react'
import { useApiRead, type Status, type WorkstationOptions, type WorkstationRecord } from '../api'
import { fmtMonth, toISO } from '../dates'
import { Code } from './ui'
import Ask from './Ask'
import Detail from './Detail'
import WorkstationForm from './WorkstationForm'

type LifeState = 'covered' | 'lapsed' | 'replace' | 'excepted' | 'unknown' | 'retired'
const LIFE_COLOR: Record<LifeState, string> = {
  covered: 'var(--color-covered)',
  lapsed: 'var(--color-lapsed)',
  replace: 'var(--color-replace)',
  excepted: 'var(--color-replace)',
  unknown: 'var(--color-ink-3)',
  retired: 'var(--color-ink-3)',
}

type Row = { w: WorkstationRecord; modelLabel: string; life: LifeState; haystack: string }

type SortKey = 'name' | 'user' | 'model' | 'site' | 'warranty'
/**
 * Pick a sortable value and place missing assignees and dates last in ascending order.
 */
const sortValue = (r: Row, k: SortKey) =>
  k === 'name' ? r.w.name ?? r.w.serviceTag
  : k === 'user' ? r.w.assignedUser ?? '￿'
  : k === 'model' ? r.modelLabel
  : k === 'site' ? r.w.site.code
  : r.w.warranty?.expiry ?? '9999'

const ROW_H = 56

/**
 * Compare stored warranty and replacement dates with the browser’s local calendar date.
 */
function lifecycle(w: WorkstationRecord, today: string): LifeState {
  if (w.status === 'Retired') return 'retired'
  if (w.replacementException) return 'excepted'
  if (w.warranty?.eligibleDate && w.warranty.eligibleDate <= today) return 'replace'
  if (!w.warranty?.expiry) return 'unknown'
  return w.warranty.expiry < today ? 'lapsed' : 'covered'
}

/**
 * Summarize the stored warranty dates and current replacement hold.
 */
function lifeShort(w: WorkstationRecord, life: LifeState) {
  if (life === 'retired') return 'Retired'
  if (life === 'unknown') return 'No warranty date'
  if (life === 'covered') return `Warranty to ${fmtMonth(w.warranty!.expiry!)}`
  if (life === 'lapsed') return `Warranty ended ${fmtMonth(w.warranty!.expiry!)}`
  if (life === 'excepted') return 'Replacement on hold'
  return `Due since ${fmtMonth(w.warranty!.eligibleDate!)}`
}
/**
 * Load live workstations and options, then display the selected site and matching records.
 */
export default function Inventory({ active, openTag, onOpenTag, catalogueRevision, initialAsk = false }: {
  active: boolean
  initialAsk?: boolean
  openTag: string | null
  onOpenTag: (tag: string | null) => void
  catalogueRevision: number
}) {
  const inventory = useApiRead<WorkstationRecord[]>('/api/workstations', catalogueRevision)
  const options = useApiRead<WorkstationOptions>('/api/workstation-options', catalogueRevision)
  const { sites, departments, statuses } = options.state.phase === 'ready'
    ? options.state.data : { sites: [], departments: [], statuses: [] }
  const today = toISO(new Date())
  // Ask opens in the side panel. Once opened it stays mounted so the
  // conversation survives opening a workstation from an answer.
  const [askOpen, setAskOpen] = useState(initialAsk)
  const [askMounted, setAskMounted] = useState(initialAsk)
  const [importing, setImporting] = useState(false)
  /**
   * Prepare searchable text and lifecycle labels when the API response changes.
   */
  const rows = useMemo(() => {
    if (inventory.state.phase !== 'ready') return []
    return inventory.state.data.map((w): Row => {
      const modelLabel = w.model ? `${w.model.manufacturer} ${w.model.name}` : ''
      return {
        w, modelLabel, life: lifecycle(w, today),
        haystack: [w.serviceTag, w.name, w.assignedUser, modelLabel].join(' ').toLowerCase(),
      }
    })
  }, [inventory.state, today])
  const locations = useMemo(() => [...new Set(rows.flatMap(({ w }) => w.location ? [w.location] : []))].sort(), [rows])
  const [siteId, setSiteId] = useState<number | null>(null)
  const [status, setStatus] = useState<Status | null>(null)
  const [query, setQuery] = useState('')
  const [deptId, setDeptId] = useState<number | null>(null)
  const [location_, setLocation] = useState<string | null>(null)
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'name', dir: 1 })
  const [showFilters, setShowFilters] = useState(false)
  const [creating, setCreating] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)

  /**
   * Show the saved workstation and clear filters that could hide it.
   */
  function showCreated(record: WorkstationRecord) {
    setCreating(false)
    setSiteId(record.site.id)
    setStatus(null)
    setDeptId(null)
    setLocation(null)
    setQuery(record.serviceTag)
    onOpenTag(record.serviceTag)
    inventory.retry()
  }

  const inSite = useMemo(() => (siteId ? rows.filter((r) => r.w.site.id === siteId) : rows), [rows, siteId])

  /**
   * Apply the filters together and break sort ties using the service tag.
   */
  const list = useMemo(() => {
    const needle = query.trim().toLowerCase()
    // Site, status, and search share one live inventory response. Leaving
    // status unset includes retired devices at the selected site.
    const out = inSite.filter(
      (r) =>
        (!needle || r.haystack.includes(needle)) &&
        (!status || r.w.status === status) &&
        (!deptId || r.w.department?.id === deptId) &&
        (!location_ || r.w.location === location_),
    )
    return out.sort((a, b) => {
      const x = sortValue(a, sort.key), y = sortValue(b, sort.key)
      return (x < y ? -1 : x > y ? 1 : a.w.serviceTag.localeCompare(b.w.serviceTag)) * sort.dir
    })
  }, [inSite, status, query, deptId, location_, sort])

  // Windowed rendering: only the rows on screen are in the DOM.
  const scroller = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [height, setHeight] = useState(600)
  useEffect(() => {
    const el = scroller.current!
    const ro = new ResizeObserver(() => setHeight(el.clientHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [status, siteId, query, deptId, location_, sort])
  const first = Math.max(0, Math.floor(scrollTop / ROW_H) - 6)
  const last = Math.min(list.length, Math.ceil((scrollTop + height) / ROW_H) + 6)

  const selectedIndex = list.findIndex((r) => r.w.serviceTag === openTag)
  const openedInitialRecord = useRef(false)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (!active || openedInitialRecord.current || params.get('open') !== 'first' || !list[0]) return
    openedInitialRecord.current = true
    onOpenTag(list[0].w.serviceTag)
  }, [active, list, onOpenTag])

  /**
   * Select the adjacent visible record and scroll its row into view.
   */
  const move = (delta: number) => {
    if (!list.length) return
    const i = Math.min(list.length - 1, Math.max(0, (selectedIndex < 0 ? -1 : selectedIndex) + delta))
    onOpenTag(list[i].w.serviceTag)
    const el = scroller.current!
    const top = i * ROW_H
    if (top < el.scrollTop) el.scrollTop = top
    else if (top + ROW_H > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW_H - el.clientHeight
  }

  useEffect(() => {
    /**
     * Focus inventory search with / when focus is outside a form control.
     */
    const onKey = (e: KeyboardEvent) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)
      if (active && e.key === '/' && !typing) {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])

  /**
   * Download the currently filtered and sorted records as CSV.
   */
  const exportCsv = () => {
    const head = ['Service tag', 'Workstation name', 'Site', 'Department', 'Model', 'Assigned user', 'Status', 'Work location', 'Warranty ends', 'Replacement eligible', 'Last sign-in']
    // Neutralize spreadsheet formula prefixes in live text before escaping CSV.
    /**
     * Quote a CSV value and neutralize text that spreadsheets could treat as a formula.
     */
    const cell = (v: unknown) => {
      const text = String(v ?? '')
      const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text
      return `"${safe.replace(/"/g, '""')}"`
    }
    const body = list.map((r) =>
      [r.w.serviceTag, r.w.name, r.w.site.name, r.w.department?.name, r.modelLabel, r.w.assignedUser, r.w.status, r.w.location, r.w.warranty?.expiry, r.w.warranty?.eligibleDate, r.w.lastLoginDate].map(cell).join(','),
    )
    const url = URL.createObjectURL(new Blob([[head.map(cell).join(','), ...body].join('\r\n')], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `workstations-${today}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const site = sites.find((s) => s.id === siteId)
  /**
   * Render a column header that toggles direction when it is already selected.
   */
  const SortHead = ({ k, children, className = '' }: { k: SortKey; children: string; className?: string }) => (
    <button
      className={`flex items-center gap-1 text-left text-sm font-medium hover:text-ink ${sort.key === k ? 'text-ink' : 'text-ink-2'} ${className}`}
      onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (s.dir === 1 ? -1 : 1) : 1 }))}
      aria-label={`Sort by ${children}`}
    >
      {children}
      {sort.key === k && (sort.dir === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
    </button>
  )

  const dept = departments.find((d) => d.id === deptId)
  const filterCount = (deptId ? 1 : 0) + (location_ ? 1 : 0) + (status ? 1 : 0)

  return (
    <div className="flex h-full">
      <section className="list flex min-w-0 flex-1 flex-col bg-sheet" aria-label="Workstations">
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
          <h1 className="text-2xl font-semibold">Workstations</h1>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={`btn border-petrol text-petrol ${askOpen ? "!bg-petrol-wash" : ""}`} aria-pressed={askOpen} onClick={() => { setAskMounted(true); setAskOpen((o) => !o); if (!askOpen) onOpenTag(null) }} title="Ask a question about the inventory in plain English"><Sparkles size={15} />Ask</button>
            <button type="button" className="btn btn-quiet text-ink-2" aria-expanded={importing} onClick={() => setImporting((o) => !o)} title="Import workstations from a spreadsheet"><Upload size={15} />Import</button>
            <button className="btn btn-quiet text-ink-2" disabled={inventory.state.phase !== 'ready'} onClick={exportCsv} title="Download the current list as a CSV file Excel can open"><Download size={15} />Export</button>
            <button type="button" className="btn" disabled={!sites.some((site) => site.active) || creating} onClick={() => setCreating(true)}>Add workstation</button>
          </div>
        </div>

        {importing && (
          <section className="flex flex-none items-start justify-between gap-3 border-b border-rule px-5 py-4">
            <div>
              <h2 className="text-lg font-semibold">Import workstations</h2>
              <p className="mt-1 text-ink-2">Importing from a spreadsheet is not connected yet.</p>
            </div>
            <button className="btn btn-quiet btn-sm" onClick={() => setImporting(false)} aria-label="Close import"><X size={16} /></button>
          </section>
        )}

        {creating && options.state.phase === 'ready' && (
          <section className="max-h-[50%] flex-none overflow-y-auto border-b border-rule px-5 py-4">
            <h2 className="mb-3 text-lg font-semibold">Add workstation</h2>
            <WorkstationForm options={options.state.data} siteId={sites.find((site) => site.id === siteId && site.active)?.id} onSaved={showCreated} onCancel={() => setCreating(false)} />
          </section>
        )}

        {options.state.phase === 'error' && <div className="flex items-center gap-3 px-5 pb-3" role="alert">
          <span>Site and department choices could not load. {options.state.message}</span>
          <button className="btn btn-sm" onClick={options.retry}>Retry choices</button>
        </div>}

        {/* These buttons filter one list. aria-pressed identifies the site in use. */}
        <nav aria-label="Inventory sites" className="flex gap-5 overflow-x-auto border-b border-rule px-5">
          {[{ id: null, name: 'All sites' }, ...sites].map((choice) => {
            const selected = choice.id === siteId
            return (
              <button
                key={choice.id ?? 'all'}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setSiteId(choice.id)
                  onOpenTag(null)
                }}
                className={`flex-none border-b-2 pt-1 pb-2.5 whitespace-nowrap ${selected ? 'border-ink font-semibold text-ink' : 'border-transparent text-ink-2 hover:text-ink'}`}
              >
                {choice.name}
              </button>
            )
          })}
        </nav>

        <div className="flex flex-wrap items-center gap-2 px-5 py-3">
          <div className="relative min-w-[220px] flex-1">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" />
            <input
              ref={searchRef}
              className="input !h-9 !pr-9 !pl-9"
              placeholder="Search service tag, name, assigned user or model"
              aria-label="Search workstations"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
            />
            {query && (
              <button className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-ink-2 hover:bg-chassis" onClick={() => setQuery('')} aria-label="Clear search"><X size={14} /></button>
            )}
          </div>
          <button className={`btn !h-9 ${showFilters || filterCount ? 'border-ink-3' : ''}`} aria-expanded={showFilters} onClick={() => setShowFilters((x) => !x)}>
            <SlidersHorizontal size={15} />Filters{filterCount > 0 && <span className="tnum rounded-full bg-ink px-1.5 text-xs text-sheet">{filterCount}</span>}
          </button>
        </div>

        {(showFilters || filterCount > 0) && (
          <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
            {showFilters ? (
              <>
                <select className="input !h-8 w-auto" aria-label="Status" value={status ?? ''} onChange={(e) => setStatus(statuses.find((choice) => choice === e.target.value) ?? null)}>
                  <option value="">Any status</option>
                  {statuses.map((choice) => <option key={choice}>{choice}</option>)}
                </select>
                <select className="input !h-8 w-auto" aria-label="Department" value={deptId ?? ''} onChange={(e) => setDeptId(e.target.value ? Number(e.target.value) : null)}>
                  <option value="">Any department</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <select className="input !h-8 w-auto" aria-label="Work location" value={location_ ?? ''} onChange={(e) => setLocation(e.target.value || null)}>
                  <option value="">Any work location</option>
                  {locations.map((l) => <option key={l}>{l}</option>)}
                </select>
              </>
            ) : (
              [status && { label: status, clear: () => setStatus(null) }, dept && { label: dept.name, clear: () => setDeptId(null) }, location_ && { label: location_, clear: () => setLocation(null) }]
                .filter((x): x is { label: string; clear: () => void } => !!x)
                .map((f) => (
                  <button key={f.label} className="inline-flex h-7 items-center gap-1 rounded-full bg-chassis px-3 text-sm hover:bg-chassis-2" onClick={f.clear} aria-label={`Remove filter ${f.label}`}>
                    {f.label}<X size={13} />
                  </button>
                ))
            )}
            {filterCount > 0 && <button className="text-sm text-ink-2 underline underline-offset-2 hover:text-ink" onClick={() => { setStatus(null); setDeptId(null); setLocation(null) }}>Clear filters</button>}
          </div>
        )}

        <div className={`row ${siteId ? '' : 'with-site'} h-9 flex-none border-y border-rule-2 bg-chassis/50`}>
          <SortHead k="name">Workstation</SortHead>
          <SortHead k="user" className="c-user">Assigned to</SortHead>
          <SortHead k="model" className="c-model">Model</SortHead>
          <SortHead k="site" className="c-site">Site</SortHead>
          <SortHead k="warranty" className="justify-end whitespace-nowrap">Lifecycle</SortHead>
        </div>

        <div
          ref={scroller}
          className="min-h-0 flex-1 overflow-y-auto"
          tabIndex={0}
          aria-label="Workstation list. Use the arrow keys to move between records."
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              move(e.key === 'ArrowDown' ? 1 : -1)
            }
          }}
        >
          {inventory.state.phase === 'loading' ? (
            <p className="p-6" role="status">Loading workstations…</p>
          ) : inventory.state.phase === 'error' ? (
            <div className="p-6" role="alert">
              <p>Could not load workstations. {inventory.state.message}</p>
              <button className="btn mt-3" onClick={inventory.retry}>Retry inventory</button>
            </div>
          ) : list.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-lg font-semibold">{query ? `Nothing matches “${query}”` : 'No workstations in this view'}</p>
              <p className="mt-1 text-ink-2">
                {query ? `Search looks at service tag, name, assigned user and model${site ? ` in ${site.name}` : ''}.` : 'Try another site, or clear the filters.'}
              </p>
              {(siteId || filterCount > 0) && (
                <button className="btn mt-4" onClick={() => { setSiteId(null); setStatus(null); setDeptId(null); setLocation(null) }}>Clear site and filters</button>
              )}
            </div>
          ) : (
            <div style={{ height: list.length * ROW_H, position: 'relative' }}>
              {list.slice(first, last).map((r, i) => {
                const on = r.w.serviceTag === openTag
                const quiet = r.life === 'covered' || r.life === 'retired'
                return (
                  <div
                    key={r.w.serviceTag}
                    onClick={() => onOpenTag(r.w.serviceTag)}
                    aria-selected={on}
                    className={`row ${siteId ? '' : 'with-site'} absolute inset-x-0 cursor-pointer border-b border-rule-2 ${on ? 'bg-petrol-wash shadow-[inset_3px_0_0_var(--color-petrol)]' : 'hover:bg-chassis/60'} ${r.w.status === 'Retired' ? 'text-ink-2' : ''}`}
                    style={{ top: (first + i) * ROW_H, height: ROW_H }}
                  >
                    <div className="min-w-0 leading-snug">
                      <div className="flex items-center gap-1.5">
                        <Code className="truncate font-semibold">{r.w.name ?? 'Unnamed'}</Code>
                        {r.w.status === 'Needs Review' && <span className="size-2 flex-none rounded-full bg-review" title="Needs review" aria-label="Needs review" />}
                      </div>
                      <Code className="text-xs text-ink-3">{r.w.serviceTag}</Code>
                    </div>
                    <div className="c-user truncate">
                      {r.w.assignedUser ?? <span className="text-ink-3">Unassigned</span>}
                    </div>
                    <div className="c-model truncate text-ink-2">{r.modelLabel}</div>
                    <div className="c-site"><Code className="text-sm text-ink-2">{r.w.site.code}</Code></div>
                    <div className={`flex items-center justify-end gap-2 text-sm whitespace-nowrap ${quiet ? 'text-ink-3' : 'text-ink'}`}>
                      {!quiet && <span className="size-2 flex-none rounded-full" style={{ background: LIFE_COLOR[r.life] }} />}
                      {lifeShort(r.w, r.life)}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="flex-none border-t border-rule-2 px-5 py-2 text-sm text-ink-3">
          {inventory.state.phase === 'ready' && <span className="tnum">{list.length.toLocaleString()} workstation{list.length === 1 ? '' : 's'}</span>}
        </div>
      </section>

      {active && askMounted && (
        <Ask hidden={!askOpen || openTag !== null} onClose={() => setAskOpen(false)} onOpenTag={onOpenTag} />
      )}
      {active && openTag && (
        <Detail
          key={openTag}
          tag={openTag}
          options={options.state.phase === 'ready' ? options.state.data : undefined}
          onSaved={inventory.retry}
          onClose={() => onOpenTag(null)}
          position={selectedIndex >= 0 ? `${selectedIndex + 1} of ${list.length.toLocaleString()}` : null}
          onStep={selectedIndex >= 0 ? move : undefined}
        />
      )}
    </div>
  )
}
