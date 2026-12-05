# IT Device Tracker API

The backend uses JSON. The local examples assume the server is running at `http://127.0.0.1:3000`. Use `Content-Type: application/json` for POST and PATCH requests.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Check whether Express is responding. |
| GET | `/api/health/db` | Check whether PostgreSQL is reachable. |
| GET | `/api/workstation-options` | Load site, department, and status choices. |
| POST | `/api/workstations` | Create a workstation. |
| GET | `/api/workstations` | List, search, filter, and sort inventory. |
| GET | `/api/workstations/:serviceTag` | Read one workstation and its related details. |
| PATCH | `/api/workstations/:serviceTag` | Update one or more manual fields. |
| DELETE | `/api/workstations/:serviceTag` | Permanently remove the workstation. |
| GET | `/api/workstations/:serviceTag/history` | Read the workstation's change history. |
| GET | `/api/sites`, `/api/departments`, `/api/models` | List catalogue records. |
| GET | `/api/sites/:id`, `/api/departments/:id`, `/api/models/:id` | Read one catalogue record. |
| POST | `/api/sites`, `/api/departments`, `/api/models` | Create a catalogue record. |
| PATCH | `/api/sites/:id`, `/api/departments/:id`, `/api/models/:id` | Update supplied catalogue fields. |
| DELETE | `/api/sites/:id`, `/api/departments/:id`, `/api/models/:id` | Remove a catalogue item. |
| GET | `/api/warranties` | List warranties, including service tags awaiting a workstation. |
| POST | `/api/warranties` | Record a warranty by service tag. |
| PATCH | `/api/warranties/:serviceTag` | Correct the warranty expiry. |
| DELETE | `/api/warranties/:serviceTag` | Remove the warranty for a service tag. |

DELETE returns `200` with `{"deleted":true}` or `404` for a missing record. Deleting a workstation removes its history and replacement hold. Its warranty remains independent. Deleting a warranty leaves the workstation in inventory. Deleting a department or model clears that reference on linked workstations. A site with linked workstations returns `409`.

## Health and lookup choices

`GET /api/health` returns `200` with `{"status":"ok"}`. The database health check returns `200` with `{"status":"ok","database":"connected"}` or `503` with `{"status":"error","database":"unavailable"}`.

`GET /api/workstation-options` returns `200` with `sites`, `departments`, and `statuses` arrays. Site objects have `id`, `name`, `code`, and `active`. Department objects have `id` and `name`. The four statuses are `Active`, `Spare`, `Needs Review`, and `Retired`.

## Create and update a workstation

| JSON field | POST | PATCH |
| --- | --- | --- |
| `serviceTag` | Required text, up to 50 characters. | Optional corrected tag, up to 50 characters. Use the current tag in the path. |
| `siteId` | Required existing site ID. | Optional existing site ID. |
| `status` | Required status from the options route. | Optional status from the options route. |
| `departmentId` | Optional existing department ID or `null`. | Optional existing department ID or `null`. |
| `assignedUser` | Optional text up to 100 characters. | Optional text up to 100 characters or `null`. |
| `location` | Optional text up to 30 characters. | Optional text up to 30 characters or `null`. |
| `purchaseOrder` | Optional text up to 50 characters. | Optional text up to 50 characters or `null`. |
| `notes` | Optional text. | Optional text or `null`. |

IDs in JSON bodies are positive integers. Creating a workstation or transferring it to another site requires an active site. Text is trimmed and blank optional text is stored as `null`. Service tags preserve case. Use the exact case and URL-encode the tag when putting it in a path.

POST returns `201` with the saved workstation and a `Location` header for its detail route. A duplicate service tag returns `409`.

PATCH requires at least one field. Omitted fields retain their current values. Send `null` to clear an optional field. Unknown and system-owned fields, such as `primaryUser`, are rejected. A successful PATCH returns `200` with the saved workstation. A missing tag returns `404`. Saving the same field value again refreshes `updatedAt` without adding a history entry.

A service tag correction returns `409` if another workstation already uses the requested tag. History and replacement holds follow the workstation, and History records the old and new tags. Warranty records keep their original tags. The workstation's displayed warranty is looked up using the corrected tag.

## Read inventory and details

`GET /api/workstations` returns `200` with an array of workstations. All supplied filters apply together.

| Query parameter | Meaning |
| --- | --- |
| `q` | Case-insensitive substring search across tag, workstation name, assigned user, manufacturer, and model. |
| `siteId` | Filter by site ID. |
| `status` | Filter by an exact status. Omit it to include all statuses, including Retired. |
| `sort` | `serviceTag` (default), `name`, `site`, or `status`. |
| `direction` | `asc` (default) or `desc`. |

`GET /api/workstations/:serviceTag` returns `200` with one workstation or `404` if the tag is absent. POST and PATCH return the same record shape. The response includes `serviceTag`, `name`, `status`, `assignedUser`, `primaryUser`, `location`, `purchaseOrder`, `notes`, `lastImagedDate`, `lastLoginDate`, `osVersion`, `createdAt`, and `updatedAt`. It also includes a `site` object and nullable `department`, `model`, `warranty`, and `replacementException` objects.

## Read history

`GET /api/workstations/:serviceTag/history` returns `200` with an array ordered by change timestamp newest first, then by descending history ID. An existing workstation with no history returns `[]`. A missing tag returns `404`.

A site transfer entry looks like this:

```json
{
  "id": 42,
  "field": "centre_id",
  "oldValue": "1",
  "newValue": "3",
  "source": "Manual edit",
  "actor": null,
  "changedAt": "2026-11-30T10:30:00",
  "oldSiteName": "Edmonton",
  "newSiteName": "Langley",
  "previousSnapshot": null
}
```

Old and new values are strings or `null`. Site labels reflect the current site catalogue and may be `null` if a site can no longer be resolved. `changedAt` reflects the stored database timestamp, which has no time zone. The current API has no authenticated actor, so its edits return a null actor. A legacy history entry has a null `field` and a `previousSnapshot` object with the stored name, primary user, status, and location.

## Try a site transfer

Use a spare test workstation and substitute a different site ID from the options route. This updates the database your backend is connected to.

```bash
base=http://127.0.0.1:3000/api
curl -sS "$base/workstation-options"
curl -i -X PATCH "$base/workstations/PASS1-SPARE" \
  -H 'Content-Type: application/json' \
  -d '{"siteId":3}'
curl -sS "$base/workstations/PASS1-SPARE/history"
```

Validation errors return `400` with an `error` message and a `field` when the problem is tied to a specific input. Oversized JSON returns `413`. Unexpected errors return `500` with a generic message.

## Maintain sites, departments, and models

Collection GET routes return arrays. Sites and departments are ordered by name, and models are ordered by manufacturer and then name. Item GET routes return one record by positive integer ID.

| Resource | Fields accepted in POST and PATCH | Read-only response fields |
| --- | --- | --- |
| Sites | `name` (50 characters), `code` (10), nullable `city` (100), nullable `provinceState` (50), and boolean `active` | `id` |
| Departments | `name` (50 characters) | `id` |
| Models | `manufacturer` (50 characters) and `name` (50) | `id` |

POST requires the site name and code, department name, or model manufacturer and name. A new site defaults to active. POST returns `201` with the saved record and an item URL in the `Location` header. PATCH requires at least one editable field and returns `200` with the updated record. An omitted field retains its value. Use `null` to clear a city's or province/state's value. Leading and trailing whitespace is trimmed and case is preserved.

Unknown fields, invalid values, and invalid IDs return `400`. Missing item IDs return `404`. Duplicate site names or codes, department names, and model names return `409` with the conflicting field. The existing database constraints compare these values case-sensitively and enforce model-name uniqueness across manufacturers.

Sites can be deactivated or reactivated using PATCH. Inactive sites continue to appear in the catalogue, workstation options, and existing inventory. They cannot receive new workstation assignments. Workstations already there can still be edited, keep the same site, or transfer to an active site. Catalogue edits retain IDs, so existing workstation references keep working and display updated labels. The catalogue routes expose GET, POST, and PATCH.

Catalogue writes and site assignment checks use the [backend database permissions](README.md#backend-database-permissions).

## Maintain warranty data

`GET /api/warranties` returns a list sorted by service tag. Each record has `serviceTag` (the serial number) and `warrantyExpiry` (the warranty end date). A legacy record can have a null expiry.

`POST /api/warranties` accepts both fields and returns `201` with the saved record. The tag does not need to exist in inventory. Duplicate tags return `409` with `field: "serviceTag"`. Leading and trailing whitespace is trimmed from tags, and matching preserves case.

`PATCH /api/warranties/:serviceTag` accepts only `warrantyExpiry` and returns `200` with the saved record. Use the exact tag case and URL-encode special characters. A missing warranty returns `404`. Both write routes require a real calendar date in `YYYY-MM-DD` format and return `400` for invalid dates and unsupported fields.

New entries are marked manual. A change to the expiry also marks the entry manual and clears the stored replacement eligibility date. Saving the same expiry preserves eligibility and the previous source flag. A later workstation with the same tag automatically shows its warranty in inventory and details.

Apply [migration 002](database/migrations/002_standalone_warranty_records.sql) before using the warranty-first workflow.

## Ask questions in plain English

`GET /api/ask` returns `{ "enabled": true }` when the server is set up for Ask.

`POST /api/ask` takes `{ "question": "How many spares are at each site?" }` (up to 500 characters). The route also accepts an optional `history` of up to 6 earlier turns, each `{ question, explanation, sql? }`, which are only context for the LLM and are never run. The frontend's AI search sends each search on its own, without history, and keeps the rows' `service_tag` values as its filter. The backend sends the question and a description of the `ask.*` reporting views to an LLM through OpenRouter. No inventory rows or personal data are sent. The default model is `openai/gpt-6-luna` with low reasoning effort; set `ASK_MODEL` and `ASK_REASONING_EFFORT` to change them.

The LLM returns either one SELECT or a refusal. It refuses only requests to change data and questions unrelated to the inventory. When a question needs data the views don't store, it uses a stated proxy instead, such as surname patterns. The SELECT then passes three checks:

1. **Guard:** the backend rejects anything that is not a single SELECT or WITH query, and blocks comments, `INTO` and data-changing or slow functions.
2. **Read-only transaction:** it runs in `BEGIN READ ONLY` with a 5-second statement timeout and at most 200 rows returned.
3. **Read-only role:** it runs as `itdt_ai_reader`, which can only SELECT from `ask.workstations`, `ask.sites` and `ask.workstation_changes` ([migration 003](database/migrations/003_ask_reporting_views.sql)).

Responses:

| Case | Status | Body |
| --- | --- | --- |
| Answer | `200` | `kind: "answer"`, `explanation`, `sql`, `columns`, `rows` (arrays), `truncated` |
| Request to change data, or a question the views can't answer | `200` | `kind: "refuse"`, `explanation` |
| Generated SQL blocked or rejected by PostgreSQL | `422` | `error`, `sql` |
| LLM unreachable | `502` | `error` |
| Ask not configured | `503` | `error` |

To turn Ask on, apply migration 003, set a password for `itdt_ai_reader`, and add `OPENROUTER_API_KEY`, `ASK_DB_USER` and `ASK_DB_PASSWORD` to `backend/.env`. Without them the AI search box on the Inventory screen says it is not set up.

## Planned backend routes

The current workstation workflow uses the routes above. A site transfer or retirement is a workstation PATCH, and PostgreSQL records its history. The routes below are proposals grouped by the next decisions they depend on.

| Priority | Proposed API work | Decisions before implementation |
| --- | --- | --- |
| 1 | Extend `GET /api/workstations` with warranty and eligibility filters. Add `GET /api/workstation-counts` built on the same predicates. | Agree on eligibility, exception, warranty override, and Needs Review rules so counts and drill-down lists match. |
| 2 | Add workstation-scoped replacement exception and replacement event routes once those rules are defined. | Decide how to release a hold, record replacements, and link the outgoing and incoming devices. Define whether a replacement changes status automatically. |
| 3 | Add `GET /api/workstations/export` if reporting needs a server-generated file or paginated inventory. | Define which columns export and reuse the list filters. The frontend already exports its filtered results. |
| 4 | Add workbook import preview and commit routes. | Validate rows before any writes. Decide when imports can create devices and which fields each import source owns. |

Authentication is a separate prerequisite for using the app with real inventory. Once there is an authenticated identity, the PATCH transaction can pass it to the history trigger as the actor.
