/* Ask API and its structured response types. */

export type AskResult =
  | { kind: 'answer'; explanation: string; sql: string; columns: string[]; rows: unknown[][]; truncated: boolean }
  | { kind: 'refuse'; explanation: string }
  | { kind: 'error'; error: string; sql?: string }

/**
 * GET /api/ask
 * Report whether the server has Ask configured.
 */
export const askStatusPath = '/api/ask'

export type AskHistoryTurn = { question: string; explanation: string; sql?: string }

/**
 * POST /api/ask
 * Input: a question, optional conversation history, and an optional abort signal.
 * Output: an answer, refusal, or error, with generated SQL when available.
 */
export async function askQuestion(question: string, history: AskHistoryTurn[] = [], signal?: AbortSignal): Promise<AskResult> {
  let response: Response
  try {
    response = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ question, history }),
      signal,
    })
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error
    return { kind: 'error', error: 'Could not reach the Device Tracker API.' }
  }
  const body = await response.json().catch(() => null)
  if (!response.ok || body === null) {
    return {
      kind: 'error',
      error: typeof body?.error === 'string' ? body.error : `The API returned HTTP ${response.status}.`,
      ...(typeof body?.sql === 'string' ? { sql: body.sql } : {}),
    }
  }
  return body as AskResult
}
