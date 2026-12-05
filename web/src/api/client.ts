/* Same-origin API transport and HTTP error handling. */

export class ApiError extends Error {
  /** Carry the backend's field name so forms can place errors beside an input. */
  constructor(message: string, readonly field?: string) {
    super(message)
  }
}

/**
 * Call a same-origin JSON endpoint.
 * Input: API path and optional fetch settings.
 * Output: decoded JSON. HTTP errors include the field name when the backend supplies it.
 */
export async function requestJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    const headers = new Headers(options.headers)
    headers.set('Accept', 'application/json')
    response = await fetch(path, { ...options, cache: 'no-store', headers })
  } catch {
    throw new Error('Could not reach the Device Tracker API.')
  }
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(typeof body?.error === 'string' ? body.error : `The API returned HTTP ${response.status}.`, typeof body?.field === 'string' ? body.field : undefined)
  }
  if (body === null) throw new Error('The API did not return a JSON response.')
  return body as T
}
