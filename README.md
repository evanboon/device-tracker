# IT Device Tracker

Device Tracker is an IT inventory application for CLAC IT, built as a CMPT 339 project. It is designed to replace the Excel inventory workbook with a PostgreSQL database and a web interface.

The web inventory reads through the Express API. Import, Ask, and Sites and lists are placeholder pages.

## Project layout

| Path | Contents |
| --- | --- |
| `database/schema.sql` | Base PostgreSQL 17 schema. Apply the workstation migration below for the current fields and history trigger. |
| `database/seed.sql` | Fictional sample data for local development. |
| `backend/` | Express and TypeScript backend with a PostgreSQL connection pool. |
| `web/` | React, Tailwind CSS, and Vite frontend for live, read-only inventory. |

## Load the database

From the repository root, use the PostgreSQL command-line tools to create a development database, load the schema, and insert the sample data.

```sh
createdb device_tracker
psql -v ON_ERROR_STOP=1 -d device_tracker \
  -f database/schema.sql \
  -f database/seed.sql \
  -f database/migrations/001_workstation_fields_and_history.sql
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
