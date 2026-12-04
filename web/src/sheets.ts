/* Read .xlsx and .csv files in the browser for Import (FR-10, R11). No library: an .xlsx file is a
   zip of XML parts, so this reads the zip directory, inflates parts with DecompressionStream, and
   parses the XML with DOMParser. Formula cells use the value Excel last calculated. */

export type Cell = string | number | boolean | null
export type Sheet = { name: string; rows: { number: number; cells: Cell[] }[] }

/**
 * Read every worksheet in an .xlsx file, or the single table in a .csv file.
 */
export async function readSpreadsheet(file: File): Promise<Sheet[]> {
  if (/\.csv$/i.test(file.name) || file.type === 'text/csv') {
    return [{ name: file.name.replace(/\.csv$/i, ''), rows: parseCsv(await file.text()) }]
  }
  const parts = await unzip(new Uint8Array(await file.arrayBuffer()))
  const xml = async (path: string) => {
    const read = parts.get(path)
    return read ? new DOMParser().parseFromString(await read(), 'application/xml') : null
  }

  const shared: string[] = []
  const sst = await xml('xl/sharedStrings.xml')
  if (sst) {
    for (const si of Array.from(sst.getElementsByTagName('si'))) {
      // Rich text splits a string into runs; phonetic guides (rPh) are not part of the value.
      shared.push(Array.from(si.getElementsByTagName('t')).filter((t) => t.parentElement?.tagName !== 'rPh').map((t) => t.textContent ?? '').join(''))
    }
  }

  const workbook = await xml('xl/workbook.xml')
  const rels = await xml('xl/_rels/workbook.xml.rels')
  if (!workbook || !rels) throw new Error('This file is not an Excel workbook (.xlsx).')
  const targets = new Map(Array.from(rels.getElementsByTagName('Relationship')).map((r) => [r.getAttribute('Id'), r.getAttribute('Target') ?? '']))

  const sheets: Sheet[] = []
  for (const el of Array.from(workbook.getElementsByTagName('sheet'))) {
    const target = targets.get(el.getAttribute('r:id') ?? el.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'))
    if (!target) continue
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`
    const doc = await xml(path)
    if (!doc) continue
    const rows: Sheet['rows'] = []
    for (const row of Array.from(doc.getElementsByTagName('row'))) {
      const cells: Cell[] = []
      for (const c of Array.from(row.getElementsByTagName('c'))) {
        const col = columnIndex(c.getAttribute('r') ?? '') ?? cells.length
        const type = c.getAttribute('t')
        const v = c.getElementsByTagName('v')[0]?.textContent ?? null
        let value: Cell = null
        if (type === 's') value = v === null ? null : shared[Number(v)] ?? null
        else if (type === 'inlineStr') value = Array.from(c.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('')
        else if (type === 'b') value = v === '1'
        else if (type === 'str' || type === 'e') value = v
        else if (v !== null && v !== '') value = Number(v)
        cells[col] = value
      }
      rows.push({ number: Number(row.getAttribute('r')) || rows.length + 1, cells: Array.from(cells, (x) => x ?? null) })
    }
    sheets.push({ name: el.getAttribute('name') ?? `Sheet ${sheets.length + 1}`, rows })
  }
  return sheets
}

/**
 * Convert a cell reference such as "AB12" to a zero-based column index.
 */
function columnIndex(ref: string): number | null {
  const letters = /^[A-Z]+/.exec(ref)?.[0]
  if (!letters) return null
  let n = 0
  for (const ch of letters) n = n * 26 + ch.charCodeAt(0) - 64
  return n - 1
}

/**
 * Read a cell as a calendar date (YYYY-MM-DD). Excel stores dates as day serial numbers.
 */
export function cellDate(value: Cell): string | null {
  if (typeof value === 'number' && value > 0) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(value * 86400000))
    return d.toISOString().slice(0, 10)
  }
  if (typeof value === 'string') {
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim())
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`
  }
  return null
}

/**
 * Parse CSV text (RFC 4180 quoting). Undo the leading apostrophe that Export adds to formula-like text.
 */
function parseCsv(text: string): Sheet['rows'] {
  const rows: Sheet['rows'] = []
  let cells: Cell[] = [], field = '', quoted = false, i = 0
  const endField = () => { cells.push(/^'[=+@-]/.test(field) ? field.slice(1) : field); field = '' }
  const endRow = () => { endField(); rows.push({ number: rows.length + 1, cells }); cells = [] }
  if (text.charCodeAt(0) === 0xfeff) i = 1
  for (; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (ch === '"') quoted = false
      else field += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') endField()
    else if (ch === '\n') endRow()
    else if (ch !== '\r') field += ch
  }
  if (field || cells.length) endRow()
  return rows
}

/**
 * List the parts of a zip file, each with a function that reads it as text.
 */
async function unzip(bytes: Uint8Array<ArrayBuffer>): Promise<Map<string, () => Promise<string>>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('This file is not an Excel workbook (.xlsx) or CSV file.')
  const count = view.getUint16(eocd + 10, true)
  let p = view.getUint32(eocd + 16, true)
  const decoder = new TextDecoder()
  const parts = new Map<string, () => Promise<string>>()
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break
    const method = view.getUint16(p + 10, true)
    const size = view.getUint32(p + 20, true)
    const nameLength = view.getUint16(p + 28, true)
    const extraLength = view.getUint16(p + 30, true)
    const commentLength = view.getUint16(p + 32, true)
    const local = view.getUint32(p + 42, true)
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLength))
    p += 46 + nameLength + extraLength + commentLength
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
    const data = bytes.subarray(start, start + size)
    parts.set(name, async () => {
      if (method === 0) return decoder.decode(data)
      if (method !== 8) throw new Error(`Unsupported compression in ${name}.`)
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
      return new Response(stream).text()
    })
  }
  return parts
}
