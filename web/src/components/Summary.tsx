/* Office summary: per-site counts like the workbook's Office Summary sheet, plus warranty warnings,
   data-quality checks and a replacement forecast. Every count opens its matching records (FR-06, FR-07, R9, R10). */

import { useMemo } from 'react'
import { AlertTriangle, ChevronRight } from 'lucide-react'
import { useApiRead, type Site, type WorkstationRecord } from '../api'
import { fmtDate, toISO } from '../dates'
import { BUCKETS, EXPIRING_DAYS, QUALITY_CHECKS, SUMMARY_COLUMNS, countBuckets, type BucketId } from '../lifecycle'
import { Code } from './ui'

export type InventoryView = { siteId: number | null; bucket: BucketId | null }

// Colour only marks the counts that need action, matching the inventory lifecycle colours.
const TONE: Partial<Record<BucketId, string>> = {
  lapsed: 'var(--color-lapsed-ink)',
  eligible: 'var(--color-replace)',
  review: 'var(--color-review)',
}

/**
 * Load live inventory and summarize it by site.
 */
export default function Summary({ onOpen, revision }: { onOpen: (view: InventoryView) => void; revision: number }) {
  const inventory = useApiRead<WorkstationRecord[]>('/api/workstations', revision)
  const today = toISO(new Date())

  const data = useMemo(() => {
    if (inventory.state.phase !== 'ready') return null
    const records = inventory.state.data
    const sites = new Map<number, Site>()
    for (const w of records) sites.set(w.site.id, w.site)
    const bySite = [...sites.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((site) => ({ site, counts: countBuckets(records.filter((w) => w.site.id === site.id), SUMMARY_COLUMNS, today) }))
    const all = countBuckets(records, [...SUMMARY_COLUMNS, ...QUALITY_CHECKS, 'expiring', 'hold', 'retired'], today)

    // Replacement forecast: in-service devices by the year they become eligible.
    const year = Number(today.slice(0, 4))
    const forecast = [
      { label: 'Eligible now', count: all.eligible, bucket: 'eligible' as BucketId },
      ...[0, 1, 2, 3].map((offset) => ({
        label: offset === 0 ? `Later in ${year}` : String(year + offset),
        count: records.filter((w) => w.status !== 'Retired' && !w.replacementException && w.warranty?.eligibleDate
          && w.warranty.eligibleDate > today && Number(w.warranty.eligibleDate.slice(0, 4)) === year + offset).length,
        bucket: null,
      })),
    ]
    return { bySite, all, forecast }
  }, [inventory.state, today])

  if (inventory.state.phase === 'loading') return <p className="p-6" role="status">Loading summary…</p>
  if (inventory.state.phase === 'error') {
    return (
      <div className="p-6" role="alert">
        <p>Could not load the inventory. {inventory.state.message}</p>
        <button className="btn mt-3" onClick={inventory.retry}>Retry</button>
      </div>
    )
  }
  const { bySite, all, forecast } = data!
  const forecastMax = Math.max(1, ...forecast.map((f) => f.count))

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-6 px-5 py-6">
        <div>
          <h1 className="text-2xl font-semibold">Summary</h1>
          <p className="text-ink-2">All sites · as of {fmtDate(today)} · select any number to see those workstations</p>
        </div>

        {(all.expiring > 0 || all.eligible > 0) && (
          <div className="flex flex-col gap-2 rounded-md border border-lapsed/40 bg-lapsed-wash px-4 py-3 sm:flex-row sm:items-center sm:gap-4" role="note">
            <AlertTriangle size={18} className="flex-none text-[#9a5f10]" aria-hidden="true" />
            <p className="flex-1">
              <b className="tnum">{all.expiring}</b> warrant{all.expiring === 1 ? 'y ends' : 'ies end'} in the next {EXPIRING_DAYS} days,
              and <b className="tnum">{all.eligible}</b> workstation{all.eligible === 1 ? ' is' : 's are'} eligible for replacement.
            </p>
            <div className="flex gap-2">
              <button className="btn btn-sm" onClick={() => onOpen({ siteId: null, bucket: 'expiring' })}>Ending soon</button>
              <button className="btn btn-sm" onClick={() => onOpen({ siteId: null, bucket: 'eligible' })}>Eligible</button>
            </div>
          </div>
        )}

        <section aria-label="Totals for all sites" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {SUMMARY_COLUMNS.map((id) => (
            <button
              key={id}
              className="group flex flex-col items-start rounded-md border border-rule bg-sheet px-4 py-3 text-left hover:border-ink-3"
              onClick={() => onOpen({ siteId: null, bucket: id })}
              title={BUCKETS[id].hint}
            >
              <span className="flex items-center gap-1.5 text-sm text-ink-2">
                {TONE[id] && <span className="size-2 rounded-full" style={{ background: TONE[id] }} />}
                {BUCKETS[id].label}
              </span>
              <span className="tnum text-2xl font-semibold">{all[id].toLocaleString()}</span>
            </button>
          ))}
        </section>

        <section className="overflow-hidden rounded-md border border-rule bg-sheet">
          <h2 className="border-b border-rule-2 px-4 py-3 font-semibold">By site</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-chassis/60 text-sm text-ink-2">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Site</th>
                  <th scope="col" className="px-3 py-2 font-medium">Code</th>
                  {SUMMARY_COLUMNS.map((id) => <th key={id} scope="col" className="px-3 py-2 text-right font-medium whitespace-nowrap">{BUCKETS[id].label}</th>)}
                </tr>
              </thead>
              <tbody>
                {bySite.map(({ site, counts }) => (
                  <tr key={site.id} className="border-t border-rule-2">
                    <th scope="row" className="px-4 py-1.5 font-medium whitespace-nowrap">
                      <button className="hover:underline" onClick={() => onOpen({ siteId: site.id, bucket: null })}>{site.name}</button>
                    </th>
                    <td className="px-3 py-1.5"><Code className="text-sm text-ink-2">{site.code}</Code></td>
                    {SUMMARY_COLUMNS.map((id) => (
                      <td key={id} className="px-1 py-0.5 text-right">
                        <CountButton value={counts[id]} tone={TONE[id]} onClick={() => onOpen({ siteId: site.id, bucket: id })} label={`${BUCKETS[id].label} at ${site.name}`} />
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="border-t-2 border-rule bg-chassis/40 font-semibold">
                  <th scope="row" className="px-4 py-1.5" colSpan={2}>All sites</th>
                  {SUMMARY_COLUMNS.map((id) => (
                    <td key={id} className="px-1 py-0.5 text-right">
                      <CountButton value={all[id]} tone={TONE[id]} onClick={() => onOpen({ siteId: null, bucket: id })} label={`${BUCKETS[id].label} at all sites`} />
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-md border border-rule bg-sheet">
            <h2 className="border-b border-rule-2 px-4 py-3 font-semibold">Data quality</h2>
            <ul>
              {QUALITY_CHECKS.map((id) => (
                <li key={id} className="border-b border-rule-2 last:border-b-0">
                  <button className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-chassis/60" onClick={() => onOpen({ siteId: null, bucket: id })}>
                    <span className="flex-1">
                      <span className="block">{BUCKETS[id].label}</span>
                      <span className="block text-sm text-ink-3">{BUCKETS[id].hint}</span>
                    </span>
                    <span className={`tnum text-lg font-semibold ${all[id] ? '' : 'text-ink-3'}`}>{all[id]}</span>
                    <ChevronRight size={16} className="text-ink-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-md border border-rule bg-sheet">
            <h2 className="border-b border-rule-2 px-4 py-3 font-semibold">Replacement forecast</h2>
            <p className="px-4 pt-3 text-sm text-ink-2">In-service workstations by when they become eligible for replacement. Devices on hold ({all.hold}) are left out.</p>
            <ul className="flex flex-col gap-2 px-4 py-3">
              {forecast.map((f) => {
                const bar = (
                  <>
                    <span className="w-28 flex-none text-left">{f.label}</span>
                    <span className="h-5 flex-1 rounded-sm bg-chassis">
                      <span className="block h-full rounded-sm" style={{ width: `${(f.count / forecastMax) * 100}%`, background: f.bucket ? 'var(--color-replace)' : 'var(--color-petrol)' }} />
                    </span>
                    <span className="tnum w-12 text-right font-semibold">{f.count}</span>
                  </>
                )
                return (
                  <li key={f.label}>
                    {f.bucket ? (
                      <button className="flex w-full items-center gap-3 rounded hover:bg-chassis/60" onClick={() => onOpen({ siteId: null, bucket: f.bucket })}>{bar}</button>
                    ) : <div className="flex items-center gap-3">{bar}</div>}
                  </li>
                )
              })}
            </ul>
            <p className="border-t border-rule-2 px-4 py-2 text-sm text-ink-3">{all.retired} retired workstations are kept for history and not counted.</p>
          </section>
        </div>
      </div>
    </div>
  )
}

/**
 * A count in the site table. Zero stays quiet; non-zero action counts take their lifecycle colour.
 */
function CountButton({ value, tone, onClick, label }: { value: number; tone?: string; onClick: () => void; label: string }) {
  return (
    <button
      className={`tnum inline-block min-w-12 rounded px-2 py-1 text-right hover:bg-petrol-wash ${value === 0 ? 'text-ink-3' : ''}`}
      style={value && tone ? { color: tone, fontWeight: 650 } : undefined}
      onClick={onClick}
      aria-label={`${label}: ${value}`}
    >
      {value.toLocaleString()}
    </button>
  )
}
