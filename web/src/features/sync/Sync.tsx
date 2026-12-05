/* Sync status page. */

/** Render the placeholder while sync is unconfigured. */
export default function Sync() {
  return (
    <section className="h-full overflow-y-auto bg-chassis" aria-labelledby="sync-title">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-6 px-5 py-6">
        <h1 id="sync-title" className="text-2xl font-semibold">Sync</h1>
        <p className="rounded-md border border-rule bg-sheet px-4 py-3 text-ink-2">No sync configured.</p>
      </div>
    </section>
  )
}
