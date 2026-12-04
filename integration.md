# Frontend integration

Inventory uses the existing Express API to browse, create, edit, and retire workstations. Sites and lists uses the catalogue API. Summary and the inventory count strip are computed in the browser from `GET /api/workstations`. AI search calls `POST /api/ask` without history. Import calls the existing create and update routes for workstations and warranties, one row at a time. There is no frontend mock store, fixture inventory, or database fallback.

## Frontend changes

| File and line | Behavior |
| --- | --- |
| [web/src/App.tsx:28](web/src/App.tsx#L28) | Displays the IT Device Tracker title and navigation. The role switch is gone. Inventory first loads when visited and keeps its filters when the user changes pages. |
| [web/src/components/Summary.tsx](web/src/components/Summary.tsx) | Per-site counts (Total, Active, Spare, Out of warranty, Replacement eligible, Needs review), a warranty warning banner, data-quality checks and a replacement forecast. Each count opens Inventory on that site and count. |
| [web/src/lifecycle.ts](web/src/lifecycle.ts) | Defines every count once. The Summary page, the inventory count strip and the list filter share these rules, so a count and its drill-down list always agree. |
| [web/src/components/AiSearch.tsx](web/src/components/AiSearch.tsx) | AI search box. Sends the text to `POST /api/ask` as a request for a workstation list, then filters the inventory to the returned `service_tag` values and shows the explanation, timing and SQL. |
| [web/src/components/ImportPanel.tsx](web/src/components/ImportPanel.tsx) and [web/src/sheets.ts](web/src/sheets.ts) | Reads .xlsx (no library) or CSV, maps workbook and export columns, checks every row against live sites, departments, statuses and records, and shows row-level errors before saving. Only Site IT fields and warranty dates are imported; IT-populated columns are listed as not imported. |
| [web/src/main.tsx:7](web/src/main.tsx#L7) | Mounts the application directly. The mock store provider has been removed. |
| [web/src/api.ts:99](web/src/api.ts#L99) | Reads JSON from the API and surfaces connection and HTTP errors. |
| [web/src/api.ts:120](web/src/api.ts#L120) | Manages loading, errors, retry, and cancellation when a request becomes obsolete. |
| [web/src/components/Inventory.tsx:61](web/src/components/Inventory.tsx#L61) | Loads records from `GET /api/workstations` and lookup choices from `GET /api/workstation-options`. Work location choices come from live records. |
| [web/src/components/Inventory.tsx:115](web/src/components/Inventory.tsx#L115) | Applies site, status, department, location, and search together in the browser. Search matches service tag, name, assigned user, and model. |
| [web/src/components/Inventory.tsx:189](web/src/components/Inventory.tsx#L189) | Exports the current filtered and sorted live inventory to CSV. |
| [web/src/components/Inventory.tsx:253](web/src/components/Inventory.tsx#L253) | Displays the database's sites in the inventory navigation. All sites clears the site selection. |
| [web/src/components/Inventory.tsx:298](web/src/components/Inventory.tsx#L298) | Offers the API's status values under Filters. With Any status selected, results can include retired devices. |
| [web/src/components/Inventory.tsx:346](web/src/components/Inventory.tsx#L346) | Distinguishes loading, API failure, and an empty result. |
| [web/src/components/Detail.tsx:25](web/src/components/Detail.tsx#L25) | Retrieves details and history independently by service tag. |
| [web/src/components/Detail.tsx:116](web/src/components/Detail.tsx#L116) | Displays live workstation fields, including separate assigned and primary users, stored warranty dates, and replacement holds. |
| [web/src/components/Detail.tsx:149](web/src/components/Detail.tsx#L149) | Displays field changes, site names when available, and legacy history snapshots. |
| [web/src/dates.ts:9](web/src/dates.ts#L9) | Formats API calendar dates without shifting them across time zones. |
| [web/vite.config.ts:12](web/vite.config.ts#L12) | Forwards `/api` requests to Express in development and preview. The default target is `http://127.0.0.1:3000`. Set `API_PROXY_TARGET` to override it. |

## Workstation writes

- [web/src/api.ts:180](web/src/api.ts#L180) adds the POST and PATCH request helpers. Field errors from Express are available to the forms.
- [web/src/components/WorkstationForm.tsx:69](web/src/components/WorkstationForm.tsx#L69) shares the form between Add and Edit. Service tag is entered on creation and stays fixed during edits. PATCH sends only changed fields. Clearing an optional value sends `null`.
- [web/src/components/Inventory.tsx:99](web/src/components/Inventory.tsx#L99) refreshes inventory and opens the saved record after creation. It selects that workstation's site and clears filters that might hide it.
- [web/src/components/Detail.tsx:41](web/src/components/Detail.tsx#L41) refreshes inventory, details, and history after a successful edit. To retire a workstation, choose Retired in the edit form and confirm the change. Other fields are preserved unless edited in the same save.

## Catalogue maintenance

- [web/src/components/SitesAndLists.tsx:77](web/src/components/SitesAndLists.tsx#L77) switches between Sites, Departments, Models, and Warranties and loads only the active tab.
- [web/src/components/SitesAndLists.tsx:211](web/src/components/SitesAndLists.tsx#L211) preserves the draft on API errors and shows field-specific feedback. A site can be deactivated or reactivated by changing its Active site checkbox.
- [web/src/api.ts:148](web/src/api.ts#L148) uses the existing catalogue GET, POST, and PATCH endpoints for reads and saves.
- [web/src/App.tsx:47](web/src/App.tsx#L47) refreshes inventory and workstation options after catalogue edits. Inactive sites stay visible as inventory filters. Workstation forms allow new assignments only to active sites and retain a workstation's current site as a choice during edits.

- [web/src/components/WarrantyList.tsx:11](web/src/components/WarrantyList.tsx#L11) shows serial numbers and warranty dates. Purchasing can add an entry before its workstation exists or correct the date later. Saves refresh the warranty list and inventory.
- [web/src/components/WarrantyList.tsx:95](web/src/components/WarrantyList.tsx#L95) keeps the serial immutable during edits and sends the date without converting it to a timestamp.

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
