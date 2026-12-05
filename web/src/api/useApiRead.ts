/* React state for reading API resources. */

import { useEffect, useState } from 'react'
import { requestJson } from './client'

type ReadState<T> =
  | { phase: 'loading' }
  | { phase: 'ready'; data: T }
  | { phase: 'error'; message: string }

/**
 * Load a JSON resource and cancel obsolete requests.
 * Input: API path and optional revision for invalidation after a write.
 * Output: loading, ready, or error state and a retry callback.
 */
export function useApiRead<T>(path: string, revision = 0) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ path: string; attempt: number; revision: number; state: ReadState<T> }>()
  useEffect(() => {
    const controller = new AbortController()
    /**
     * Publish the response only while its request is still current.
     */
    const settle = (state: ReadState<T>) => {
      if (!controller.signal.aborted) setResult({ path, attempt, revision, state })
    }
    void requestJson<T>(path, { signal: controller.signal }).then(
      (data) => settle({ phase: 'ready', data }),
      (error: Error) => settle({ phase: 'error', message: error.message }),
    )
    return () => controller.abort()
  }, [path, attempt, revision])

  // Display results only for the current path, retry attempt, and revision.
  const state: ReadState<T> = result?.path === path && result.attempt === attempt && result.revision === revision
    ? result.state : { phase: 'loading' }
  return { state, retry: () => setAttempt((value) => value + 1) }
}
