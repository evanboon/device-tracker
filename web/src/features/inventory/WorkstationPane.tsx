/* Responsive shell shared by workstation panes. */

import type { ReactNode } from 'react'

/** Render a side panel on desktop and an overlay on narrow screens. */
export default function WorkstationPane({ label, onDismiss, children }: {
  label: string
  onDismiss?: () => void
  children: ReactNode
}) {
  return (
    <>
      <div className="fixed inset-0 z-30 bg-ink/30 xl:hidden" onClick={onDismiss} />
      <aside aria-label={label} className="sheet-in fixed inset-y-0 right-0 z-40 flex w-full max-w-[440px] flex-col border-l border-rule bg-sheet xl:static xl:z-auto xl:w-[420px] xl:flex-none">
        {children}
      </aside>
    </>
  )
}
