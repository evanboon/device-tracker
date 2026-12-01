// Create and configure the shared PostgreSQL connection pool.

import pg from "pg";
import { env } from "../config/env.js";

export const pool = new pg.Pool({
    host: env.database.host,
    port: env.database.port,
    database: env.database.name,
    user: env.database.user,
    password: env.database.password,

    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000
});

pool.on("error", (err) => {
    console.error("Unexpected database pool error:", err);
});