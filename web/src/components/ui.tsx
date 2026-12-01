/* Shared presentation for service tags, workstation names, and other identifiers. */

import type { ReactNode } from 'react'

/**
 * Render an identifier in a monospace font that keeps similar characters distinct.
 */
export function Code({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`font-mono tracking-[-0.01em] ${className}`}>{children}</span>
}
