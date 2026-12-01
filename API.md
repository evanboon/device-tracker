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
| GET | `/api/workstations/:serviceTag/history` | Read the workstation's change history. |

## Health and lookup choices

`GET /api/health` returns `200` with `{"status":"ok"}`. The database health check returns `200` with `{"status":"ok","database":"connected"}` or `503` with `{"status":"error","database":"unavailable"}`.

`GET /api/workstation-options` returns `200` with `sites`, `departments`, and `statuses` arrays. Site objects have `id`, `name`, `code`, and `active`. Department objects have `id` and `name`. The four statuses are `Active`, `Spare`, `Needs Review`, and `Retired`.

## Create and update a workstation

| JSON field | POST | PATCH |
| --- | --- | --- |
| `serviceTag` | Required text, up to 50 characters. | Read-only. Use the tag in the path. |
| `siteId` | Required existing site ID. | Optional existing site ID. |
| `status` | Required status from the options route. | Optional status from the options route. |
| `departmentId` | Optional existing department ID or `null`. | Optional existing department ID or `null`. |
| `assignedUser` | Optional text up to 100 characters. | Optional text up to 100 characters or `null`. |
| `location` | Optional text up to 30 characters. | Optional text up to 30 characters or `null`. |
| `purchaseOrder` | Optional text up to 50 characters. | Optional text up to 50 characters or `null`. |
| `notes` | Optional text. | Optional text or `null`. |

IDs in JSON bodies are positive integers. Text is trimmed and blank optional text is stored as `null`. Service tags preserve case. Use the exact case and URL-encode the tag when putting it in a path.

POST returns `201` with the saved workstation and a `Location` header for its detail route. A duplicate service tag returns `409`.

PATCH requires at least one field. Omitted fields retain their current values. Send `null` to clear an optional field. Unknown and system-owned fields, such as `primaryUser`, are rejected. A successful PATCH returns `200` with the saved workstation. A missing tag returns `404`. Saving the same field value again refreshes `updatedAt` without adding a history entry.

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
