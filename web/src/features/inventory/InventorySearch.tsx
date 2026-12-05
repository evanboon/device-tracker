/* Shared keyword and AI search controls for Inventory. */

import { useEffect, useRef, useState, type Ref } from 'react'
import { Database, Loader2, Search, ShieldCheck, Sparkles, X } from 'lucide-react'
import { askQuestion, askStatusPath } from '../../api/ask'
import { useApiRead } from '../../api/useApiRead'
import { Code } from '../../components/RecordDisplay'

export type AiFilter = {
  query: string
  // A null tag set leaves results governed by the other inventory filters.
  tags: Set<string> | null
  explanation: string
  sql?: string
  truncated: boolean
  seconds: number
}

const MAX_LENGTH = 400

export type SearchMode = 'keyword' | 'ai'

/** Share one input between live keyword filtering and submitted AI requests. */
export default function InventorySearch({ mode, onModeChange, query, onQueryChange, inputRef, onResult }: {
  mode: SearchMode
  onModeChange: (mode: SearchMode) => void
  query: string
  onQueryChange: (query: string) => void
  inputRef: Ref<HTMLInputElement>
  onResult: (filter: AiFilter | null) => void
}) {
  const { state: status } = useApiRead<{ enabled: boolean }>(askStatusPath)
  const enabled = status.phase === 'ready' && status.data.enabled
  const isAi = mode === 'ai'
  const [pending, setPending] = useState(false)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [mode, query])

  /** Send the current prompt and publish only the latest AI result. */
  async function run() {
    const prompt = query.trim()
    if (!prompt || !enabled || !isAi) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    const started = performance.now()
    try {
      // Request a workstation list so a usable result includes service_tag.
      const result = await askQuestion(`Find the workstations that match this search: ${prompt}`, [], controller.signal)
      if (controller.signal.aborted || request.current !== controller) return
      const seconds = (performance.now() - started) / 1000
      if (result.kind === 'answer') {
        const col = result.columns.indexOf('service_tag')
        onResult(col < 0
          ? { query: prompt, tags: null, explanation: 'This search did not return a list of workstations. Try describing the devices you want to find. Counts and breakdowns are on the Summary page.', sql: result.sql, truncated: false, seconds }
          : { query: prompt, tags: new Set(result.rows.map((row) => String(row[col]))), explanation: result.explanation, sql: result.sql, truncated: result.truncated, seconds })
      } else if (result.kind === 'refuse') {
        onResult({ query: prompt, tags: null, explanation: result.explanation, truncated: false, seconds })
      } else {
        onResult({ query: prompt, tags: null, explanation: result.error, sql: result.sql, truncated: false, seconds })
      }
    } catch (error) {
      if (!controller.signal.aborted && request.current === controller) {
        onResult({
          query: prompt, tags: null, explanation: error instanceof Error ? error.message : 'AI search failed.',
          truncated: false, seconds: (performance.now() - started) / 1000,
        })
      }
    } finally {
      if (request.current === controller) {
        request.current = null
        setPending(false)
      }
    }
  }

  function changeQuery(value: string) {
    request.current?.abort()
    request.current = null
    setPending(false)
    onQueryChange(value)
    onResult(null)
  }

  return (
    <form className="flex min-w-0 flex-1 items-stretch rounded-md border border-rule bg-sheet focus-within:border-petrol"
      onSubmit={(event) => { event.preventDefault(); void run() }}>
      <div role="group" aria-label="Search mode" className="flex shrink-0 items-center gap-0.5 border-r border-rule p-0.5">
        {([
          { value: 'keyword', label: 'Search', accessibleLabel: 'Keyword search', Icon: Search },
          { value: 'ai', label: 'AI', accessibleLabel: 'AI search', Icon: Sparkles },
        ] as const).map(({ value, label, accessibleLabel, Icon }) => (
          <button key={value} type="button" aria-label={accessibleLabel} aria-pressed={mode === value}
            className={`inline-flex h-8 items-center gap-1 rounded px-1.5 text-xs sm:px-2 ${mode === value
              ? 'bg-petrol-deep font-semibold text-white' : 'text-ink-2 hover:bg-petrol-wash'}`}
            onClick={() => {
              if (mode === value) return
              changeQuery('')
              onModeChange(value)
            }}>
            <Icon size={15} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <div className="relative min-w-0 flex-1">
        <input ref={inputRef} className="h-9 w-full bg-transparent pr-9 pl-2.5 placeholder:text-ink-3"
          placeholder={isAi
            ? status.phase === 'loading' ? 'Checking AI search…'
              : enabled ? 'Ask for Dell laptops in Langley…' : 'AI search is unavailable'
            : 'Search tag, name, user or model'}
          aria-label={isAi ? 'AI search. Describe workstations and press Enter.' : 'Search workstations'}
          readOnly={isAi && !enabled} maxLength={isAi ? MAX_LENGTH : undefined} value={query}
          onChange={(event) => changeQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && (query || pending)) {
              event.preventDefault()
              changeQuery('')
            }
          }}
          enterKeyHint="search"
        />
        {query && <button type="button" className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-ink-2 hover:bg-chassis"
          onClick={() => changeQuery('')} aria-label={isAi ? 'Clear AI search' : 'Clear search'}><X size={14} /></button>}
      </div>
      {isAi && pending && <>
        <Loader2 size={16} className="mr-2 self-center animate-spin text-petrol" aria-hidden="true" />
        <span className="sr-only" role="status">Searching…</span>
      </>}
    </form>
  )
}

/**
 * Show AI match counts, the explanation, and the SQL when available.
 */
export function AiResult({ filter, shown, onClear }: { filter: AiFilter; shown: number; onClear: () => void }) {
  const failed = filter.tags === null
  const total = filter.tags?.size ?? 0
  return (
    <div className={`mx-5 mb-3 rounded-md border px-3 py-2 ${failed ? 'border-rule bg-review-wash' : 'border-petrol/30 bg-petrol-wash/50'}`} role="status">
      <div className="flex items-start gap-2">
        <Sparkles size={15} className="mt-0.5 flex-none text-petrol" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p>
            <span className="font-medium">AI search “{filter.query}”</span>
            {!failed && (
              <span className="text-ink-2">
                {' · '}{filter.truncated ? `first ${total}` : total} match{total === 1 ? '' : 'es'}
                {shown !== total && ` · ${shown} in this view`}
              </span>
            )}
            <span className="text-ink-3"> · {filter.seconds.toFixed(1)} s</span>
          </p>
          <p className="text-sm text-ink-2">{filter.explanation}</p>
          {filter.sql && (
            <details className="mt-1">
              <summary className="inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink">
                <Database size={13} aria-hidden="true" /> SQL that ran
                <span className="inline-flex items-center gap-1 text-ink-3"><ShieldCheck size={13} aria-hidden="true" /> read-only</span>
              </summary>
              <pre className="mt-1 max-h-48 overflow-auto rounded border border-rule bg-sheet px-2 py-1.5 text-xs whitespace-pre-wrap"><Code>{filter.sql}</Code></pre>
            </details>
          )}
        </div>
        <button className="btn btn-quiet btn-sm" onClick={onClear} aria-label="Clear AI search"><X size={15} /></button>
      </div>
    </div>
  )
}
