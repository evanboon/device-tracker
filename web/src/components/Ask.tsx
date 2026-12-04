/* Ask panel on the Inventory screen: a plain-English question, the answer, the SQL behind it, and matching workstations (T13). */

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUp, Database, ShieldCheck, Sparkles, X } from 'lucide-react'
import { askQuestion, askStatusPath, useApiRead, type AskResult } from '../api'
import { Code } from './ui'

const EXAMPLES = [
  'How many spares are at each site?',
  'Which workstations are due for replacement?',
  'Which devices have a warranty ending in the next 12 months?',
  'Who is using Lenovo laptops in Calgary?',
]

type Turn = { question: string; result: AskResult | null }

/**
 * Format one result cell. Dates arrive from Express as ISO strings.
 */
function cell(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T00:00:00(\.000)?Z$/.test(value)) return value.slice(0, 10)
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) return value.slice(0, 16).replace('T', ' ')
  return String(value)
}

/**
 * Show the Ask panel beside the inventory list. Each answer lists the SQL that
 * ran, and service tags open the workstation's details. The panel stays mounted
 * while hidden, so the conversation survives opening a workstation.
 */
export default function Ask({ onOpenTag, onClose, hidden }: { onOpenTag: (tag: string) => void; onClose: () => void; hidden: boolean }) {
  const { state: status } = useApiRead<{ enabled: boolean }>(askStatusPath)
  const [draft, setDraft] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const pending = turns.length > 0 && turns[turns.length - 1]!.result === null
  const enabled = status.phase === 'ready' && status.data.enabled
  const input = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => { if (!hidden) input.current?.focus() }, [hidden])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [turns])
  useEffect(() => {
    if (hidden) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hidden, onClose])

  async function submit(question: string) {
    const q = question.trim()
    if (!q || pending) return
    setDraft('')
    // Send the last few finished turns so follow-up questions keep their context.
    const history = turns
      .filter((turn) => turn.result !== null && turn.result.kind !== 'error')
      .slice(-6)
      .map((turn) => {
        const r = turn.result as Exclude<AskResult, { kind: 'error' }>
        return { question: turn.question, explanation: r.explanation, sql: r.kind === 'answer' ? r.sql : undefined }
      })
    setTurns((t) => [...t, { question: q, result: null }])
    const result = await askQuestion(q, history)
    setTurns((t) => t.map((turn, i) => (i === t.length - 1 ? { ...turn, result } : turn)))
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void submit(draft)
  }

  return (
    <div className={hidden ? 'hidden' : 'contents'}>
      <div className="fixed inset-0 z-30 bg-ink/30 xl:hidden" onClick={onClose} />
      <aside aria-label="Ask" className="sheet-in fixed inset-y-0 right-0 z-40 flex w-full max-w-[560px] flex-col border-l border-rule bg-sheet xl:static xl:z-auto xl:w-[520px] xl:flex-none">
      <div className="flex flex-none items-center gap-2 border-b border-rule-2 py-2 pr-2 pl-5">
        <Sparkles size={16} className="text-petrol" aria-hidden="true" />
        <h2 className="font-semibold">Ask</h2>
        <span className="truncate text-sm text-ink-3">Questions in plain English · read-only</span>
        <button className="btn btn-quiet btn-sm ml-auto" onClick={onClose} aria-label="Close Ask"><X size={16} /></button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
        {status.phase === 'ready' && !enabled && (
          <p className="rounded-md border border-rule bg-chassis px-4 py-3 text-ink-2">
            Ask is not set up on this server. An administrator needs to set <Code>OPENROUTER_API_KEY</Code>,{' '}
            <Code>ASK_DB_USER</Code> and <Code>ASK_DB_PASSWORD</Code> for the backend.
          </p>
        )}
        {status.phase === 'error' && (
          <p className="rounded-md border border-rule bg-review-wash px-4 py-3">{status.message}</p>
        )}

        {turns.length === 0 && enabled && (
          <div className="flex flex-col items-start gap-2" aria-label="Example questions">
            <p className="text-ink-2">Ask about the inventory, for example:</p>
            {EXAMPLES.map((q) => (
              <button key={q} type="button" className="btn btn-sm h-auto max-w-full py-1.5 text-left whitespace-normal" onClick={() => void submit(q)}>{q}</button>
            ))}
          </div>
        )}

        <ol className="flex flex-col gap-6">
          {turns.map((turn, i) => (
            <li key={i} className="flex flex-col gap-3">
              <p className="self-end rounded-lg bg-petrol-wash px-4 py-2 font-medium">{turn.question}</p>
              {turn.result === null ? <p className="text-ink-3" role="status">Writing and running a query…</p> : <Answer result={turn.result} onOpenTag={onOpenTag} />}
            </li>
          ))}
        </ol>
        <div ref={end} />
      </div>

        <form onSubmit={onSubmit} className="flex flex-none items-end gap-2 border-t border-rule bg-sheet px-5 py-3">
          <label htmlFor="ask-input" className="sr-only">Question</label>
          <textarea
            ref={input}
            id="ask-input"
            rows={2}
            maxLength={500}
            className="input min-h-[3rem] flex-1 resize-none"
            placeholder={enabled ? 'e.g. How many active workstations are in Winnipeg?' : 'Ask is not set up'}
            disabled={!enabled}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit(draft) }
            }}
          />
          <button type="submit" className="btn h-12 w-12 border-petrol !bg-petrol text-white hover:!bg-petrol-deep" disabled={!enabled || pending || draft.trim() === ''} aria-label="Ask">
            <ArrowUp size={18} aria-hidden="true" />
          </button>
        </form>
      </aside>
    </div>
  )
}

/**
 * Render one answer: the explanation, the result table and the SQL that produced it.
 */
function Answer({ result, onOpenTag }: { result: AskResult; onOpenTag: (tag: string) => void }) {
  if (result.kind === 'refuse') {
    return <p className="rounded-md border border-rule bg-lapsed-wash px-4 py-3">{result.explanation}</p>
  }
  if (result.kind === 'error') {
    return (
      <div className="flex flex-col gap-2">
        <p className="rounded-md border border-rule bg-review-wash px-4 py-3">{result.error}</p>
        {result.sql && <SqlBlock sql={result.sql} />}
      </div>
    )
  }

  const tagCol = result.columns.indexOf('service_tag')
  const single = result.rows.length === 1 && result.columns.length === 1
  return (
    <div className="flex flex-col gap-3">
      <p>{result.explanation}</p>
      {single ? (
        <p className="text-3xl font-semibold tabular-nums">{cell(result.rows[0]![0])}</p>
      ) : result.rows.length === 0 ? (
        <p className="text-ink-2">No matching records.</p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-rule">
          <table className="w-full text-left text-sm">
            <thead className="bg-chassis text-ink-2">
              <tr>{result.columns.map((c) => <th key={c} scope="col" className="px-3 py-2 font-medium whitespace-nowrap">{c.replaceAll('_', ' ')}</th>)}</tr>
            </thead>
            <tbody>
              {result.rows.map((row, r) => (
                <tr key={r} className="border-t border-rule-2">
                  {row.map((v, c) => (
                    <td key={c} className="px-3 py-1.5 whitespace-nowrap">
                      {c === tagCol && typeof v === 'string' ? (
                        <button type="button" className="text-petrol underline-offset-2 hover:underline" onClick={() => onOpenTag(v)} title="Open workstation details">
                          <Code>{v}</Code>
                        </button>
                      ) : cell(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result.rows.length > 0 && <p className="text-sm text-ink-3">
        {result.rows.length} {result.rows.length === 1 ? 'row' : 'rows'}{result.truncated ? ' (first 200 shown)' : ''}
        {tagCol >= 0 ? ' · Select a service tag to open its details' : ''}
      </p>}
      <SqlBlock sql={result.sql} />
    </div>
  )
}

/**
 * Show the SQL that ran, so users can check how the answer was produced.
 */
function SqlBlock({ sql }: { sql: string }) {
  return (
    <details className="rounded-md border border-rule bg-chassis">
      <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm text-ink-2">
        <Database size={14} aria-hidden="true" /> SQL that ran
        <span className="ml-auto flex items-center gap-1 text-ink-3"><ShieldCheck size={14} aria-hidden="true" /> read-only</span>
      </summary>
      <pre className="overflow-x-auto border-t border-rule px-3 py-2 text-sm"><Code>{sql}</Code></pre>
    </details>
  )
}
