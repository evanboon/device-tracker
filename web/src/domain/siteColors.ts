/* Site color palette and automatic color assignment. */

export const SITE_COLORS = [
  { label: 'Slate blue', value: '#B8C8E3' },
  { label: 'Sage', value: '#AECBBB' },
  { label: 'Blush', value: '#E4B4AE' },
  { label: 'Amber', value: '#E4C794' },
  { label: 'Lavender', value: '#CDBFE4' },
  { label: 'Aqua', value: '#A9CBD1' },
]

/** Return the saved color or choose a stable palette entry from the site ID. */
export function siteColor(id: number, color: string | null | undefined) {
  return color ?? SITE_COLORS[(id - 1) % SITE_COLORS.length].value
}
