# IT Device Tracker

Device Tracker is an IT inventory application. It is designed to replace the Excel inventory workbook with a PostgreSQL database and a web interface.

The web app reads through the Express API. Summary shows per-site counts like the workbook's Office Summary sheet, and every count opens its records. Inventory has two searches: an instant text search, and AI search, which turns a plain-English description into read-only SQL through `POST /api/ask` (see [API.md](API.md#ask-questions-in-plain-english)) and keeps the matching workstations. Import reads the inventory workbook (.xlsx) or an exported CSV, checks each row, and saves through the existing workstation and warranty routes. Sites and lists uses the catalogue API for maintenance.

## Project layout

| Path | Contents |
| --- | --- |
| `database/schema.sql` | Base PostgreSQL 17 schema. Apply the workstation migration below for the current fields and history trigger. |
| `database/seed.sql` | Fictional sample data for local development, with 560 workstations across seven sites. |
| `backend/` | Express and TypeScript backend with a PostgreSQL connection pool. |
| `web/` | React, Tailwind CSS, and Vite frontend for live inventory and catalogue maintenance. |

## Load the database

From the repository root, use the PostgreSQL command-line tools to create a development database, load the schema, and insert the sample data.

```sh
createdb device_tracker
psql -v ON_ERROR_STOP=1 -d device_tracker \
  -f database/schema.sql \
  -f database/migrations/001_workstation_fields_and_history.sql \
  -f database/migrations/002_standalone_warranty_records.sql \
  -f database/migrations/003_ask_reporting_views.sql \
  -f database/migrations/004_site_colors.sql \
  -f database/migrations/005_workstation_deletion.sql \
  -f database/seed.sql
```

### Backend database permissions

Express connects to `device_tracker` as `device_tracker_app`. The app role can connect to the database, use the `public` schema, read and write rows, and use sequences to generate IDs. The `admin` role owns the database objects and runs schema migrations.

To reproduce the app grants, open the pgAdmin Query Tool for `device_tracker` as `admin` after the app role has been created. The first set covers existing objects. The default privileges cover future tables and sequences created by `admin`. If another role runs migrations, configure defaults for that role as well.

```sql
BEGIN;

GRANT CONNECT ON DATABASE device_tracker TO device_tracker_app;
GRANT USAGE ON SCHEMA public TO device_tracker_app;

GRANT SELECT, INSERT, UPDATE, DELETE
    ON ALL TABLES IN SCHEMA public TO device_tracker_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO device_tracker_app;

ALTER DEFAULT PRIVILEGES FOR ROLE admin IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO device_tracker_app;
ALTER DEFAULT PRIVILEGES FOR ROLE admin IN SCHEMA public
    GRANT USAGE ON SEQUENCES TO device_tracker_app;

COMMIT;
```

These grants cover data access. Schema ownership, schema creation, and table truncation are outside the app role's grant set.

To prevent direct edits or deletes on workstation history, apply this exception after the broad table grants. Deleting a workstation still removes its history through the foreign key.

```sql
REVOKE UPDATE, DELETE ON TABLE public.workstation_history
FROM device_tracker_app;
```

## Run the backend

Load the database first. Then install the backend dependencies.

```sh
cd backend
npm ci
```

Create a local `backend/.env` file with the database connection settings for `device_tracker`. Use the variable names defined in `backend/src/config/env.ts`. Keep `.env` out of version control.

```sh
npm run dev
```

## Run the frontend

Keep Express running and start Vite from the repository root. Open the local URL that Vite prints. Vite forwards `/api` to Express at `http://127.0.0.1:3000` by default.

```sh
cd web
npm ci
npm run dev
```

See [the API reference](API.md) and [the frontend integration notes](integration.md).
