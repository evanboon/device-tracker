# Frontend integration

Inventory is read-only and uses the existing Express API. Import, Ask, and Sites and lists remain in the navigation as disconnected placeholder pages. There is no frontend mock store, fixture inventory, or database fallback.

## Frontend changes

| File and line | Behavior |
| --- | --- |
| [web/src/App.tsx:28](web/src/App.tsx#L28) | Displays the IT Device Tracker title and navigation. The role switch is gone. Inventory first loads when visited and keeps its filters when the user changes pages. |
| [web/src/App.tsx:76](web/src/App.tsx#L76) | Renders the placeholder message for Import, Ask, and Sites and lists. These pages have no actions or data requests of their own. |
| [web/src/main.tsx:7](web/src/main.tsx#L7) | Mounts the application directly. The mock store provider has been removed. |
| [web/src/api.ts:59](web/src/api.ts#L59) | Reads JSON from the API and surfaces connection and HTTP errors. |
| [web/src/api.ts:77](web/src/api.ts#L77) | Manages loading, errors, retry, and cancellation when a request becomes obsolete. |
| [web/src/components/Inventory.tsx:60](web/src/components/Inventory.tsx#L60) | Loads records from `GET /api/workstations` and lookup choices from `GET /api/workstation-options`. Work location choices come from live records. |
| [web/src/components/Inventory.tsx:98](web/src/components/Inventory.tsx#L98) | Applies site, status, department, location, and search together in the browser. Search matches service tag, name, assigned user, and model. |
| [web/src/components/Inventory.tsx:172](web/src/components/Inventory.tsx#L172) | Exports the current filtered and sorted live inventory to CSV. |
| [web/src/components/Inventory.tsx:226](web/src/components/Inventory.tsx#L226) | Displays the database's sites in the inventory navigation. All sites clears the site selection. |
| [web/src/components/Inventory.tsx:271](web/src/components/Inventory.tsx#L271) | Offers the API's status values under Filters. With Any status selected, results can include retired devices. |
| [web/src/components/Inventory.tsx:319](web/src/components/Inventory.tsx#L319) | Distinguishes loading, API failure, and an empty result. |
| [web/src/components/Detail.tsx:24](web/src/components/Detail.tsx#L24) | Retrieves details and history independently by service tag. |
| [web/src/components/Detail.tsx:92](web/src/components/Detail.tsx#L92) | Displays live workstation fields, including separate assigned and primary users, stored warranty dates, and replacement holds. |
| [web/src/components/Detail.tsx:125](web/src/components/Detail.tsx#L125) | Displays field changes, site names when available, and legacy history snapshots. |
| [web/src/dates.ts:9](web/src/dates.ts#L9) | Formats API calendar dates without shifting them across time zones. |
| [web/vite.config.ts:12](web/vite.config.ts#L12) | Forwards `/api` requests to Express in development and preview. The default target is `http://127.0.0.1:3000`. Set `API_PROXY_TARGET` to override it. |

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

Open the Vite URL. Select a site in the inventory row and verify that the displayed workstations belong to it. Open Filters to select a status, then select a workstation to inspect its details and history. Open Import, Ask, and Sites and lists to verify that the pages display only their placeholder text.

Production hosting needs to serve the web build over HTTP and forward `/api` to Express on the same browser origin.

## Backend and test results

The existing options endpoint already returns site names and IDs, so this change needed no new backend implementation or schema changes. Search, filters, and sorting still run over the full inventory response. Server-side pagination could be added if the inventory grows.

Frontend type checking and the production build passed. Static rendering checks covered the inventory shell and all three placeholder pages. The Vite development and preview proxies both returned three database sites, eight workstations, and live details and history. Browser clicks were not automated.
