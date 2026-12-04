/* Shared presentation for service tags, workstation names, and other identifiers. */

import type { ReactNode } from 'react'

/**
 * Render an identifier in a monospace font that keeps similar characters distinct.
 */
export function Code({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`font-mono tracking-[-0.01em] ${className}`}>{children}</span>
}

// Status colours, like the workbook's conditional formatting on the Status column.
const STATUS_STYLE: Record<string, string> = {
  Active: 'bg-covered-wash text-[#1d6b5c]',
  Spare: 'bg-petrol-wash text-petrol-deep',
  'Needs Review': 'bg-review-wash text-[#a1321f]',
  Retired: 'bg-chassis-2 text-ink-2',
}

/**
 * Show a workstation status as a coloured label.
 */
export function StatusPill({ status, small = false }: { status: string; small?: boolean }) {
  return (
    <span className={`inline-flex flex-none items-center rounded-full font-medium whitespace-nowrap ${small ? 'px-1.5 text-2xs leading-4' : 'px-2 py-0.5 text-sm'} ${STATUS_STYLE[status] ?? 'bg-chassis text-ink-2'}`}>
      {status}
    </span>
  )
}
