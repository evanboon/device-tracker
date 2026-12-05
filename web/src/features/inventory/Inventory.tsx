/* List live workstations and apply the inventory view to the returned records. */

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { ArrowDown, ArrowUp, Download, SlidersHorizontal, Upload, X } from 'lucide-react'
import { useApiRead } from '../../api/useApiRead'
import { type WorkstationOptions, type WorkstationRecord } from '../../api/workstations'
import { fmtMonth, toISO } from '../../lib/dates'
import { BUCKETS, SUMMARY_COLUMNS, countBuckets, lifecycle, type BucketId, type InventoryView, type LifeState } from '../../domain/lifecycle'
import { siteColor } from '../../domain/siteColors'
import { Code, StatusPill } from '../../components/RecordDisplay'
import InventorySearch, { AiResult, type AiFilter, type SearchMode } from './InventorySearch'
import ImportPanel from '../import/ImportPanel'
import WorkstationDetail from './WorkstationDetail'
import AddWorkstationPane from './AddWorkstationPane'

const LIFE_COLOR: Record<LifeState, string> = {
  covered: 'var(--color-covered)',
  lapsed: 'var(--color-lapsed)',
  replace: 'var(--color-replace)',
  excepted: 'var(--color-replace)',
  unknown: 'var(--color-ink-3)',
  retired: 'var(--color-ink-3)',
}

// Dot colours in the count strip, matching the lifecycle colours in the list.
const STRIP_TONE: Partial<Record<BucketId, string>> = {
  lapsed: 'var(--color-lapsed)',
  eligible: 'var(--color-replace)',
  review: 'var(--color-review)',
}

type Row = { w: WorkstationRecord; modelLabel: string; life: LifeState; haystack: string }

type SortKey = 'name' | 'user' | 'status' | 'model' | 'site' | 'warranty'
/**
 * Pick a sortable value and place missing assignees and dates last in ascending order.
 */
const sortValue = (r: Row, k: SortKey) =>
  k === 'name' ? r.w.name ?? r.w.serviceTag
  : k === 'user' ? r.w.assignedUser ?? '￿'
  : k === 'status' ? r.w.status
  : k === 'model' ? r.modelLabel
  : k === 'site' ? r.w.site.code
  : r.w.warranty?.expiry ?? '9999'

const ROW_H = 56
const WORKSTATION_FILTERS: BucketId[] = [...SUMMARY_COLUMNS, 'retired']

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
export default function Inventory({ active, openTag, onOpenTag, catalogueRevision, view }: {
  active: boolean
  view: (InventoryView & { nonce: number }) | null
  openTag: string | null
  onOpenTag: Dispatch<SetStateAction<string | null>>
  catalogueRevision: number
}) {
  const inventory = useApiRead<WorkstationRecord[]>('/api/workstations', catalogueRevision)
  const options = useApiRead<WorkstationOptions>('/api/workstation-options', catalogueRevision)
  const { sites, departments, statuses } = options.state.phase === 'ready'
    ? options.state.data : { sites: [], departments: [], statuses: [] }
  const today = toISO(new Date())
  const [importing, setImporting] = useState(false)
  // AI search narrows the list to the service tags its read-only query returned.
  const [ai, setAi] = useState<AiFilter | null>(null)
  // Use the same bucket for quick filters and Summary drill-downs.
  const [bucket, setBucket] = useState<BucketId | null>(view ? view.bucket : 'total')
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
  const [siteId, setSiteId] = useState<number | null>(view?.siteId ?? null)
  const [query, setQuery] = useState('')
  const [searchMode, setSearchMode] = useState<SearchMode>('keyword')
  const [deptId, setDeptId] = useState<number | null>(null)
  const [location_, setLocation] = useState<string | null>(null)
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'user', dir: 1 })
  const [showFilters, setShowFilters] = useState(false)
  const [creating, setCreating] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const filtersRef = useRef<HTMLDivElement>(null)
  const filtersButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!active || !showFilters) return
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !filtersRef.current?.contains(event.target)) setShowFilters(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [active, showFilters])

  /**
   * Apply a drill-down from the Summary page: its site and count, with nothing else hiding records.
   */
  useEffect(() => {
    if (!view) return
    setSiteId(view.siteId)
    setBucket(view.bucket)
    setDeptId(null)
    setLocation(null)
    setQuery('')
    setSearchMode('keyword')
    setAi(null)
  }, [view])

  /**
   * Show the saved workstation and clear filters that could hide it.
   */
  function showCreated(record: WorkstationRecord) {
    setCreating(false)
    setSiteId(record.site.id)
    setDeptId(null)
    setLocation(null)
    setBucket(null)
    setAi(null)
    setSearchMode('keyword')
    setQuery(record.serviceTag)
    onOpenTag(record.serviceTag)
    inventory.retry()
  }

  const inSite = useMemo(() => (siteId ? rows.filter((r) => r.w.site.id === siteId) : rows), [rows, siteId])
  // Count and display rows from the same site, search, and advanced-filter scope.
  // Each quick filter then applies its own predicate to that shared set.
  const matchingRows = useMemo(() => {
    const needle = searchMode === 'keyword' ? query.trim().toLowerCase() : ''
    return inSite.filter((r) =>
      (!needle || r.haystack.includes(needle)) &&
      (!ai?.tags || ai.tags.has(r.w.serviceTag)) &&
      (!deptId || r.w.department?.id === deptId) &&
      (!location_ || r.w.location === location_),
    )
  }, [inSite, query, searchMode, ai, deptId, location_])
  const counts = useMemo(() => countBuckets(matchingRows.map((r) => r.w), SUMMARY_COLUMNS, today), [matchingRows, today])

  const list = useMemo(() => {
    const out = bucket ? matchingRows.filter((r) => BUCKETS[bucket].test(r.w, today)) : [...matchingRows]
    return out.sort((a, b) => {
      const x = sortValue(a, sort.key), y = sortValue(b, sort.key)
      return (x < y ? -1 : x > y ? 1 : a.w.serviceTag.localeCompare(b.w.serviceTag)) * sort.dir
    })
  }, [matchingRows, sort, bucket, today])

  // Render the visible window and nearby rows. Spacers preserve the full scroll height.
  const scroller = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [height, setHeight] = useState(600)
  useEffect(() => {
    const el = scroller.current!
    const ro = new ResizeObserver(() => {
      setHeight(el.clientHeight)
      setScrollTop(el.scrollTop)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [siteId, query, deptId, location_, sort, ai, bucket])
  const visibleCount = list.length
  const windowTop = Math.min(scrollTop, Math.max(0, visibleCount * ROW_H - height))
  const first = Math.max(0, Math.floor(windowTop / ROW_H) - 6)
  const last = Math.min(visibleCount, Math.ceil((windowTop + height) / ROW_H) + 6)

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
  const filterCount = (deptId ? 1 : 0) + (location_ ? 1 : 0)
  /**
   * Clear every filter that can hide records, including AI search and a selected count.
   */
  const clearAll = () => { setSiteId(null); setDeptId(null); setLocation(null); setBucket(null); setAi(null); setQuery(''); setSearchMode('keyword') }

  return (
    <div className="flex h-full min-h-0">
      <section className="list flex min-h-0 min-w-0 flex-1 flex-col bg-sheet" aria-labelledby="inventory-title">
        <div className="shrink-0 border-b border-rule bg-chassis">
          <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
            <h1 id="inventory-title" className="text-2xl font-semibold">Inventory</h1>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="btn btn-quiet text-ink-2" aria-expanded={importing} onClick={() => setImporting((o) => !o)} title="Import workstations from a spreadsheet"><Upload size={15} />Import</button>
              <button className="btn btn-quiet text-ink-2" disabled={inventory.state.phase !== 'ready'} onClick={exportCsv} title="Download the current list as a CSV file Excel can open"><Download size={15} />Export</button>
              <button type="button" className="btn" disabled={!sites.some((site) => site.active) || creating} onClick={() => setCreating(true)}>Add workstation</button>
            </div>
          </div>

          {/* These buttons filter one list. aria-pressed identifies the site in use. */}
          <nav aria-label="Inventory sites" className="flex gap-2 overflow-x-auto px-5">
            {[{ id: null, name: 'All sites', color: null }, ...sites].map((choice) => {
              const selected = choice.id === siteId
              const color = choice.id === null
                ? 'var(--color-petrol-deep)'
                : `color-mix(in srgb, ${siteColor(choice.id, choice.color)} 78%, var(--color-ink))`
              return (
                <button
                  key={choice.id ?? 'all'}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setSiteId(choice.id)
                    onOpenTag(null)
                  }}
                  className={`relative flex-none px-3 pt-1.5 pb-2.5 text-sm whitespace-nowrap focus-visible:outline-offset-[-3px] ${selected ? 'font-semibold text-ink' : 'text-ink-2 hover:text-ink'}`}
                >
                  {choice.name}
                  {selected && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px] rounded-t"
                    style={{ backgroundColor: color }} />}
                </button>
              )
            })}
          </nav>
        </div>

        {importing && (
          <ImportPanel
            existing={inventory.state.phase === 'ready' ? inventory.state.data : []}
            options={options.state.phase === 'ready' ? options.state.data : undefined}
            onClose={() => setImporting(false)}
            onImported={inventory.retry}
          />
        )}

        {options.state.phase === 'error' && <div className="flex items-center gap-3 px-5 pb-3" role="alert">
          <span>Site and department choices could not load. {options.state.message}</span>
          <button className="btn btn-sm" onClick={options.retry}>Retry choices</button>
        </div>}

        <div className="flex shrink-0 items-center gap-2 px-5 py-3">
          <InventorySearch mode={searchMode} onModeChange={setSearchMode} query={query}
            onQueryChange={setQuery} inputRef={searchRef} onResult={setAi} />
          <div ref={filtersRef} className="relative shrink-0" onKeyDown={(event) => {
            if (event.key === 'Escape' && showFilters) {
              event.preventDefault()
              setShowFilters(false)
              filtersButton.current?.focus()
            }
          }}>
            <button ref={filtersButton} type="button" aria-expanded={showFilters}
              aria-controls={showFilters ? 'inventory-filters' : undefined}
              className={`btn h-9 ${showFilters || filterCount ? 'bg-petrol-wash text-petrol-deep' : 'text-ink-2'}`}
              onClick={() => setShowFilters((open) => !open)}>
              <SlidersHorizontal size={15} aria-hidden="true" />Filters
              {filterCount > 0 && <span className="tnum text-xs">· {filterCount}</span>}
            </button>
            {showFilters && (
              <div id="inventory-filters" role="group" aria-label="Inventory filters"
                className="absolute right-0 top-full z-20 mt-1 grid w-72 max-w-[calc(100vw-2.5rem)] gap-3 rounded-md border border-rule bg-sheet p-3 shadow-lg">
                <label className="grid gap-1 text-sm text-ink-2">
                  Workstations
                  <select className="input !h-8" value={bucket ?? ''}
                    onChange={(event) => setBucket(event.target.value ? event.target.value as BucketId : null)}>
                    <option value="">All workstations</option>
                    {WORKSTATION_FILTERS.map((id) => <option key={id} value={id}>{BUCKETS[id].label}</option>)}
                    {bucket && !WORKSTATION_FILTERS.includes(bucket) && <option value={bucket}>{BUCKETS[bucket].label}</option>}
                  </select>
                </label>
                <label className="grid gap-1 text-sm text-ink-2">
                  Department
                  <select className="input !h-8" value={deptId ?? ''} onChange={(event) => setDeptId(event.target.value ? Number(event.target.value) : null)}>
                    <option value="">Any department</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-sm text-ink-2">
                  Work location
                  <select className="input !h-8" value={location_ ?? ''} onChange={(event) => setLocation(event.target.value || null)}>
                    <option value="">Any work location</option>
                    {locations.map((location) => <option key={location}>{location}</option>)}
                  </select>
                </label>
                <div className="flex justify-between gap-2">
                  <button type="button" className="btn btn-quiet btn-sm" disabled={!bucket && !filterCount}
                    onClick={() => { setBucket(null); setDeptId(null); setLocation(null) }}>Clear filters</button>
                  <button type="button" className="btn btn-sm" onClick={() => {
                    setShowFilters(false)
                    filtersButton.current?.focus()
                  }}>Done</button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Counts for the selected site, like the header row of each workbook site sheet. Each count is a filter. */}
        <div className="flex gap-1.5 overflow-x-auto border-t border-rule-2 px-5 py-2" role="group" aria-label={`Counts for ${site?.name ?? 'all sites'}`}>
          {SUMMARY_COLUMNS.map((id) => {
            const on = bucket === id
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                title={BUCKETS[id].hint}
                onClick={() => setBucket(on ? null : id)}
                className={`flex flex-none items-baseline gap-1.5 rounded-md border px-2.5 py-1 text-sm ${on ? 'border-petrol bg-petrol-wash text-ink' : 'border-transparent text-ink-2 hover:bg-chassis'}`}
              >
                {STRIP_TONE[id] && <span className="size-2 self-center rounded-full" style={{ background: STRIP_TONE[id] }} />}
                {BUCKETS[id].label}
                <span className="tnum font-semibold text-ink">{counts[id].toLocaleString()}</span>
              </button>
            )
          })}
        </div>

        {ai && <AiResult filter={ai} shown={list.length} onClear={() => { setAi(null); setQuery('') }} />}

        {(filterCount > 0 || (bucket && !SUMMARY_COLUMNS.includes(bucket))) && (
          <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
            {[
              bucket && !SUMMARY_COLUMNS.includes(bucket) && { key: 'bucket', label: BUCKETS[bucket].label, clear: () => setBucket(null) },
              dept && { key: 'department', label: dept.name, clear: () => setDeptId(null) },
              location_ && { key: 'location', label: location_, clear: () => setLocation(null) },
            ].map((filter) => filter && (
              <button key={filter.key} type="button" className="inline-flex h-7 items-center gap-1 rounded-full bg-chassis px-3 text-sm hover:bg-chassis-2"
                onClick={filter.clear} aria-label={`Remove filter ${filter.label}`}>
                {filter.label}<X size={13} aria-hidden="true" />
              </button>
            ))}
          </div>
        )}

        <div className={`row ${siteId ? '' : 'with-site'} h-9 flex-none border-y border-rule-2 bg-chassis/50`}>
          <SortHead k="user" className="c-user">Assigned to</SortHead>
          <SortHead k="name">Workstation</SortHead>
          <SortHead k="status">Status</SortHead>
          <SortHead k="model" className="c-model">Model</SortHead>
          <SortHead k="site" className="c-site">Site</SortHead>
          <SortHead k="warranty" className="justify-end whitespace-nowrap">Lifecycle</SortHead>
        </div>

        <div
          ref={scroller}
          className="min-h-0 flex-1 overflow-y-auto [overflow-anchor:none]"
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
              <p className="text-lg font-semibold">{query ? `Nothing matches “${query}”` : ai?.tags ? 'No AI search matches in this view' : 'No workstations in this view'}</p>
              <p className="mt-1 text-ink-2">
                {query ? `Search looks at service tag, name, assigned user and model${site ? ` in ${site.name}` : ''}.`
                  : ai?.tags && ai.tags.size > 0 ? `AI search found ${ai.tags.size} workstation${ai.tags.size === 1 ? '' : 's'}, but the site or filters hide them.`
                  : 'Try another site, or clear the filters.'}
              </p>
              {(siteId || filterCount > 0 || bucket || ai || query) && (
                <button className="btn mt-4" onClick={clearAll}>Clear site, search and filters</button>
              )}
            </div>
          ) : (
            <>
              <div aria-hidden="true" style={{ height: first * ROW_H }} />
              {list.slice(first, last).map((r) => {
                const on = r.w.serviceTag === openTag
                const quiet = r.life === 'covered' || r.life === 'retired'
                return (
                  <div
                    key={r.w.serviceTag}
                    onClick={() => onOpenTag(r.w.serviceTag)}
                    aria-selected={on}
                    className={`row ${siteId ? '' : 'with-site'} cursor-pointer border-b border-rule-2 ${on ? 'bg-petrol-wash shadow-[inset_3px_0_0_var(--color-petrol)]' : 'hover:bg-chassis/60'} ${r.w.status === 'Retired' ? 'text-ink-2' : ''}`}
                    style={{ height: ROW_H }}
                  >
                    <div className="c-user truncate">
                      {r.w.assignedUser ?? <span className="text-ink-3">Unassigned</span>}
                    </div>
                    <div className="min-w-0 leading-snug">
                      <div className="flex items-center gap-1.5">
                        <Code className="truncate font-semibold">{r.w.name ?? 'Unnamed'}</Code>
                      </div>
                      <div className="flex items-center gap-1.5" title={r.w.serviceTag}>
                        <Code className="truncate text-xs text-ink-3">{r.w.serviceTag}</Code>
                      </div>
                    </div>
                    <div><StatusPill status={r.w.status} small /></div>
                    <div className="c-model truncate text-ink-2">{r.modelLabel}</div>
                    <div className="c-site"><Code className="text-sm text-ink-2">{r.w.site.code}</Code></div>
                    <div className={`flex items-center justify-end gap-2 text-right text-sm leading-snug ${quiet ? 'text-ink-3' : 'text-ink'}`}>
                      {!quiet && <span className="size-2 flex-none rounded-full" style={{ background: LIFE_COLOR[r.life] }} />}
                      {lifeShort(r.w, r.life)}
                    </div>
                  </div>
                )
              })}
              <div aria-hidden="true" style={{ height: (visibleCount - last) * ROW_H }} />
            </>
          )}
        </div>

        <div className="flex-none border-t border-rule-2 px-5 py-2 text-sm text-ink-3" role="status">
          {inventory.state.phase === 'ready' && <span className="tnum">{visibleCount.toLocaleString()} workstation{visibleCount === 1 ? '' : 's'}</span>}
        </div>
      </section>

      {active && creating && options.state.phase === 'ready' && (
        <AddWorkstationPane options={options.state.data} onSaved={showCreated} onCancel={() => setCreating(false)} />
      )}
      {active && !creating && openTag && (
        <WorkstationDetail
          key={openTag}
          tag={openTag}
          options={options.state.phase === 'ready' ? options.state.data : undefined}
          onSaved={(record) => {
            if (record.serviceTag !== openTag) onOpenTag(record.serviceTag)
            inventory.retry()
          }}
          onClose={() => onOpenTag(null)}
          onDeleted={() => {
            onOpenTag((tag) => tag === openTag ? null : tag)
            inventory.retry()
          }}
          position={selectedIndex >= 0 ? `${selectedIndex + 1} of ${list.length.toLocaleString()}` : null}
          onStep={selectedIndex >= 0 ? move : undefined}
        />
      )}
    </div>
  )
}
