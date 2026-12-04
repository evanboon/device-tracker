/* AI search (R12, proposal "AI features"): a plain-English search box that narrows the inventory list.
   It is a one-shot search, not a conversation. The backend's /api/ask turns the text into one read-only
   SELECT over the ask.* views, and the list keeps only the service tags that query returned. */

import { useEffect, useRef, useState } from 'react'
import { Database, Loader2, ShieldCheck, Sparkles, X } from 'lucide-react'
import { askQuestion, askStatusPath, useApiRead } from '../api'
import { toISO } from '../dates'
import { Code } from './ui'

export type AiFilter = {
  query: string
  // null when the search failed or returned no workstation list; the list is then left unfiltered.
  tags: Set<string> | null
  explanation: string
  sql?: string
  truncated: boolean
  seconds: number
}

const MAX_LENGTH = 400

/**
 * The AI search input. Enter runs the search; Escape clears it.
 */
export default function AiSearch({ value, onChange }: { value: AiFilter | null; onChange: (filter: AiFilter | null) => void }) {
  const { state: status } = useApiRead<{ enabled: boolean }>(askStatusPath)
  const enabled = status.phase === 'ready' && status.data.enabled
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const request = useRef<AbortController | null>(null)

  // Clearing the filter elsewhere (chip, "clear all", a summary drill-down) also clears the box.
  useEffect(() => { if (!value) setDraft((d) => (pending ? d : '')) }, [value, pending])
  useEffect(() => () => request.current?.abort(), [])

  async function run() {
    const query = draft.trim()
    if (!query || !enabled) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    const started = performance.now()
    try {
      // Phrase every search as a request for a workstation list, so the query returns service tags.
      // Today's date and the naming convention let the model answer without reasoning, which halves
      // the wait (ASK_REASONING_EFFORT=none): otherwise it guesses dates and misses laptops.
      const prompt = `Today is ${toISO(new Date())}. Workstation names follow SITE-LT-... for laptops and SITE-DT-... for desktops. `
        + `Find the workstations that match this search: ${query}`
      const result = await askQuestion(prompt, [], controller.signal)
      const seconds = (performance.now() - started) / 1000
      if (result.kind === 'answer') {
        const col = result.columns.indexOf('service_tag')
        onChange(col < 0
          ? { query, tags: null, explanation: 'This search did not return a list of workstations. Try describing the devices you want to find. Counts and breakdowns are on the Summary page.', sql: result.sql, truncated: false, seconds }
          : { query, tags: new Set(result.rows.map((row) => String(row[col]))), explanation: result.explanation, sql: result.sql, truncated: result.truncated, seconds })
      } else if (result.kind === 'refuse') {
        onChange({ query, tags: null, explanation: result.explanation, truncated: false, seconds })
      } else {
        onChange({ query, tags: null, explanation: result.error, sql: result.sql, truncated: false, seconds })
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') throw error
    } finally {
      if (request.current === controller) {
        request.current = null
        setPending(false)
      }
    }
  }

  function clear() {
    request.current?.abort()
    request.current = null
    setPending(false)
    setDraft('')
    onChange(null)
  }

  return (
    <form
      className="relative min-w-[220px] flex-1 basis-[240px]"
      onSubmit={(e) => { e.preventDefault(); void run() }}
      title={enabled ? 'Describe the workstations in plain English, then press Enter' : undefined}
    >
      {pending
        ? <Loader2 size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 animate-spin text-petrol" aria-hidden="true" />
        : <Sparkles size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-petrol" aria-hidden="true" />}
      <input
        className="input !h-9 !border-petrol/40 !bg-petrol-wash/40 !pr-9 !pl-9 hover:!border-petrol focus-visible:!border-petrol"
        placeholder={status.phase === 'ready' && !enabled ? 'AI search is not set up on this server' : 'AI search, e.g. Dell laptops in Kelowna'}
        aria-label="AI search. Describe workstations in plain English and press Enter."
        maxLength={MAX_LENGTH}
        disabled={!enabled}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && clear()}
        enterKeyHint="search"
      />
      {(draft || value || pending) && (
        <button type="button" className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-ink-2 hover:bg-chassis" onClick={clear} aria-label="Clear AI search"><X size={14} /></button>
      )}
      {pending && <span className="sr-only" role="status">Searching…</span>}
    </form>
  )
}

/**
 * The line under the search boxes that says what AI search matched and shows the SQL it ran.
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
