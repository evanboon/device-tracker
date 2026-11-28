# Device Tracker

Device Tracker is an IT inventory application for CLAC IT, built as a CMPT 339 project. It is designed to replace the Excel inventory workbook with a PostgreSQL database and a web interface.

Currently /web is independent from the backend and database.

## Project layout

| Path | Contents |
| --- | --- |
| `database/schema.sql` | Schema exported from the PostgreSQL 17 development server. It defines seven tables and triggers that maintain `updated_at` and log changes to workstation names, assigned users, statuses, and work locations. |
| `database/seed.sql` | Fictional sample data for local development. |
| `backend/` | Express and TypeScript backend with a PostgreSQL connection pool. |
| `web/` | Interactive React, Tailwind CSS, and Vite prototype. It uses generated mock data and runs independently of the backend. |

## Load the database

From the repository root, use the PostgreSQL command-line tools to create a development database, load the schema, and insert the sample data.

```sh
createdb device_tracker
psql -v ON_ERROR_STOP=1 -d device_tracker \
  -f database/schema.sql \
  -f database/seed.sql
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

## Run the frontend prototype

From the repository root, start Vite and open the local URL it prints. The prototype can run on its own with mock data.

```sh
cd web
npm install
npm run dev
```
