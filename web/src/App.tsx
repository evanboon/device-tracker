/* Application shell, navigation, and cross-page inventory state. */

import { useState } from 'react'
import Inventory from './features/inventory/Inventory'
import SitesAndLists from './features/catalogue/SitesAndLists'
import Summary from './features/summary/Summary'
import Sync from './features/sync/Sync'
import type { InventoryView } from './domain/lifecycle'
import deviceTrackerLogo from './assets/device-tracker.svg?inline'

const NAV = [
  { id: 'inventory', label: 'Inventory' },
  { id: 'summary', label: 'Summary' },
  { id: 'reference', label: 'Sites and lists' },
  { id: 'sync', label: 'Sync' },
] as const

type Screen = (typeof NAV)[number]['id']

/**
 * Pick a page from the optional screen URL parameter.
 * Open Inventory when no recognized page is requested.
 */
function initialScreen(): Screen {
  const requested = new URLSearchParams(window.location.search).get('screen')
  if (requested === 'intune') return 'sync'
  return NAV.find(({ id }) => id === requested)?.id ?? 'inventory'
}

/**
 * Render the selected page and preserve shared inventory state.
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
   * Open the inventory on the site and count chosen on the Summary page.
   */
  function openView(next: InventoryView) {
    setView((current) => ({ ...next, nonce: (current?.nonce ?? 0) + 1 }))
    setOpenTag(null)
    navigate('inventory')
  }

  /** Refresh inventory records and lookup choices after catalogue writes. */
  function refreshInventoryCatalogues() {
    setCatalogueRevision((revision) => revision + 1)
  }

  return (
    <div className="app flex flex-col">
      <header className="flex flex-none flex-wrap items-center gap-x-8 gap-y-1 bg-spruce px-4 pt-2 text-spruce-ink sm:pt-0">
        <div className="flex items-center gap-2.5 sm:h-12">
          <img src={deviceTrackerLogo} width={28} height={28} alt="" />
          <span className="text-lg font-bold tracking-[-0.01em] text-white">IT Device Tracker</span>
        </div>
        <nav aria-label="Main" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto sm:self-stretch">
          {NAV.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => navigate(id)}
              aria-current={screen === id ? 'page' : undefined}
              className={`relative px-3 py-2.5 font-medium whitespace-nowrap focus-visible:outline-blush sm:py-0 ${screen === id ? 'text-white after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t after:bg-blush' : 'text-spruce-mute hover:text-white'}`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="relative min-h-0 flex-1">
        {visitedInventory && (
          <div className={screen === 'inventory' ? 'absolute inset-0' : 'hidden'}>
            <Inventory active={screen === 'inventory'} openTag={openTag} onOpenTag={setOpenTag} catalogueRevision={catalogueRevision} view={view} />
          </div>
        )}
        {screen === 'summary' && <Summary onOpen={openView} revision={catalogueRevision} />}
        {screen === 'reference' && <SitesAndLists onSaved={refreshInventoryCatalogues} />}
        {screen === 'sync' && <Sync />}
      </main>
    </div>
  )
}
