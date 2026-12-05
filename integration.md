# Frontend integration

Inventory uses the Express API to browse, create, edit, retire, and delete workstations. Summary computes counts from the same inventory data. Sites and lists maintains catalogue and warranty records. Sync is a placeholder.

## Frontend structure

| Path | Responsibility |
| --- | --- |
| [web/src/App.tsx](web/src/App.tsx) and [web/src/main.tsx](web/src/main.tsx) | Mount React, show the app navigation, and coordinate inventory selection and refreshes across pages. |
| [web/src/api](web/src/api) | Same-origin HTTP client, API read state, and modules for workstation, catalogue, warranty, and Ask endpoints. |
| [web/src/features/inventory](web/src/features/inventory) | Inventory grid, filters, keyword and AI search, CSV export, and the workstation detail and add panes. |
| [web/src/features/catalogue](web/src/features/catalogue) | Sites, departments, models, and warranties, including inline edits and deletion. |
| [web/src/features/import](web/src/features/import) | Read XLSX or CSV, preview validated rows, and save through the existing workstation and warranty routes. |
| [web/src/features/summary](web/src/features/summary) and [web/src/features/sync](web/src/features/sync) | Summary counts and forecast, plus the sync placeholder. |
| [web/src/components](web/src/components) | Shared inline editor, delete button, and record display controls. |
| [web/src/domain](web/src/domain) | Device Tracker rules shared by features, such as lifecycle buckets and default site colors. |
| [web/src/lib](web/src/lib) | General-purpose helpers, such as date formatting. |
| [web/src/assets](web/src/assets) and [web/src/styles](web/src/styles) | The shared logo and favicon SVG, theme tokens, and responsive styles. |

## Data flows

- Inventory loads workstations and lookup options, then applies site, search, and filters in the browser. The footer and CSV export use the filtered list. Active excludes retired devices, and In-Use also excludes spares.
- Keyword search filters as you type. AI Search submits to `POST /api/ask` on Enter and filters by the returned service tags. The result displays the explanation, timing, and SQL when available.
- Add workstation saves a draft through POST. In the details pane, inline edits PATCH one field at a time, including service tag corrections. The details pane reads change history separately. The IT-populated section stays read-only.
- Sites and lists loads each tab on its first visit. Sites can be deactivated or assigned a color. Catalogue and warranty writes refresh the inventory and workstation options.
- Import validates workbook or CSV rows in the browser before sending individual requests. It can write Site IT fields and warranty dates. IT-populated workstation fields are excluded.

## Run and review locally

Start Express and Vite in separate terminals.

```bash
# Terminal 1
cd backend
npm run dev
```

```bash
# Terminal 2
cd web
npm ci
npm run dev
```

Open the Vite URL. Select a site in the inventory row and verify that the displayed workstations belong to it. Open Filters to select a status, then select a workstation to inspect its details and history. Create a disposable spare, transfer it to a second site, clear its notes, and verify the history. Then edit its status to Retired and look it up under the Retired filter. In Sites and lists, add a test department, rename it, and verify the updated label in the workstation department picker. For sites, try deactivating one and verify it remains in the inventory bar but disappears from the new-workstation form. In Warranties, add a serial that is absent from inventory, edit its date, then add a workstation with that same serial and verify its warranty. On Summary, select a count and verify the inventory list shows the same number. Run an AI search such as “Dell laptops in Kelowna” and open its SQL. Import the sanitized workbook template and check the row-level errors (departments that do not exist) before saving.

Production hosting needs to serve the web build over HTTP and forward `/api` to Express on the same browser origin.

## Backend and test results

Catalogue saves use the [backend database permissions](README.md#backend-database-permissions).

Frontend type checking and the production build passed. A smoke test through Vite, Express, and temporary PostgreSQL covered catalogue reads, creation, editing, duplicates, site deactivation and reactivation, and updated labels on referenced inventory. It also verified that the Sites and lists shell renders. Browser interactions were not automated.

The Warranty tab build and smoke test passed, including the tab shell and list, create, duplicate handling, and edit requests through Vite. Apply [migration 002](database/migrations/002_standalone_warranty_records.sql) before entering warranties for devices that are absent from inventory.
