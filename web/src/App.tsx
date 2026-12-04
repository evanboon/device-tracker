/* Render the application shell and switch between the summary, inventory and catalogue pages. */

import { useState } from 'react'
import Inventory from './components/Inventory'
import SitesAndLists from './components/SitesAndLists'
import Summary, { type InventoryView } from './components/Summary'

const NAV = [
  { id: 'summary', label: 'Summary' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'reference', label: 'Sites and lists' },
] as const

type Screen = (typeof NAV)[number]['id']

/**
 * Pick a page from the optional screen URL parameter.
 * Unknown page names fall back to the summary, which opens like the workbook's Office Summary sheet.
 */
function initialScreen(): Screen {
  const requested = new URLSearchParams(window.location.search).get('screen')
  return NAV.find(({ id }) => id === requested)?.id ?? 'summary'
}

/**
 * Show live inventory and catalogues, with placeholders for future pages.
 * Inventory stays mounted so navigation preserves its selection and filters.
 */
export default function App() {
  const [screen, setScreen] = useState(initialScreen)
  const [visitedInventory, setVisitedInventory] = useState(screen === 'inventory')
  const [openTag, setOpenTag] = useState<string | null>(null)
  const [catalogueRevision, setCatalogueRevision] = useState(0)
  // A drill-down from the Summary page. The nonce re-applies the same view if it is chosen twice.
  const [view, setView] = useState<(InventoryView & { nonce: number }) | null>(null)

  /**
   * Switch pages and defer inventory requests until the first inventory visit.
   */
  function navigate(next: Screen) {
    if (next === 'inventory') setVisitedInventory(true)
    setScreen(next)
  }

  /**
   * Invalidate inventory labels and form choices after a catalogue save.
   */
  /**
   * Open the inventory on the site and count chosen on the Summary page.
   */
  function openView(next: InventoryView) {
    setView((current) => ({ ...next, nonce: (current?.nonce ?? 0) + 1 }))
    setOpenTag(null)
    navigate('inventory')
  }

  function refreshInventoryCatalogues() {
    setCatalogueRevision((revision) => revision + 1)
  }

  return (
    <div className="app flex flex-col">
      <header className="flex flex-none flex-wrap items-center gap-x-8 gap-y-1 bg-spruce px-4 pt-2 text-spruce-ink sm:pt-0">
        <div className="flex items-center gap-2.5 sm:h-12">
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
            <rect x="1" y="3" width="20" height="13" rx="2" stroke="currentColor" strokeWidth="1.6" />
            <path d="M7 19.5h8M11 16v3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M4.5 12.5h4l1.5-3 2 5 1.5-2h4" stroke="#7fd1bf" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="text-lg font-bold tracking-[-0.01em] text-white">IT Device Tracker</span>
        </div>
        <nav aria-label="Main" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto sm:self-stretch">
          {NAV.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => navigate(id)}
              aria-current={screen === id ? 'page' : undefined}
              className={`relative px-3 py-2.5 font-medium whitespace-nowrap sm:py-0 ${screen === id ? 'text-white after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t after:bg-[#7fd1bf]' : 'text-spruce-mute hover:text-white'}`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="relative min-h-0 flex-1">
        {visitedInventory && (
          <div className={screen === 'inventory' ? 'h-full' : 'hidden'}>
            <Inventory active={screen === 'inventory'} openTag={openTag} onOpenTag={setOpenTag} catalogueRevision={catalogueRevision} view={view} />
          </div>
        )}
        {screen === 'summary' && <Summary onOpen={openView} revision={catalogueRevision} />}
        {screen === 'reference' && <SitesAndLists onSaved={refreshInventoryCatalogues} />}
      </main>
    </div>
  )
}
