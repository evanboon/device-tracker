/* Format calendar dates from the inventory API for display and comparison. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * Read the calendar part of an ISO date or timestamp.
 * Avoid shifting the displayed date when the browser is in another time zone.
 */
function dateParts(iso: string) {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number)
  return { year, month: MONTHS[month - 1], day }
}

/**
 * Convert a browser-local date to YYYY-MM-DD for calendar-date comparisons.
 */
export function toISO(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/**
 * Display a calendar date, or a placeholder if the API returned null.
 */
export function fmtDate(iso: string | null): string {
  if (!iso) return 'Not set'
  const { year, month, day } = dateParts(iso)
  return `${month} ${day}, ${year}`
}

/**
 * Display a calendar date as a month and year for compact inventory rows.
 */
export function fmtMonth(iso: string): string {
  const { year, month } = dateParts(iso)
  return `${month} ${year}`
}
