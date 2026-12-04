/* Configure the Express app, mount API routes, and handle request errors. */

import express from "express";
import helmet from "helmet";
import { askRouter } from "./ask/router.js";
import { catalogueRouter } from "./catalogue/router.js";
import { pool } from "./db/pool.js";
import { warrantyRouter } from "./warranties/router.js";
import { workstationRouter } from "./workstations/router.js";

export const app = express();

// Middleware
app.use(helmet()); //Handles HTTP security-related headers
app.use(express.json());

// App health check
/**
 * GET /api/health
 * Report whether the Express server can answer requests.
 * Return a JSON status of ok when Express handles the request.
 */
app.get("/api/health", (req, res) => {
    res.json({
        status: "ok"
    });
});

// DB health check
/**
 * GET /api/health/db
 * Check whether the backend can connect to PostgreSQL and execute a query.
 * Run SELECT 1 with no inputs. PostgreSQL returns one row containing 1.
 * Return 200 on success or 503 when the query fails.
 */
app.get("/api/health/db", async (req, res) => {
    try {
        await pool.query("SELECT 1");

        res.json({
            status: "ok",
            database: "connected"
        });
    } catch (error) {
        console.error("Database connection failed:", error);

        res.status(503).json({
            status: "error",
            database: "unavailable"
        });
    }
});

// Mount API routers after JSON parsing so write handlers receive decoded bodies.
app.use("/api", workstationRouter);
app.use("/api", catalogueRouter);
app.use("/api", warrantyRouter);
app.use("/api", askRouter);


/**
 * Return JSON for malformed requests and log unexpected backend errors.
 * Delegate to Express if the response headers have already been sent.
 */
app.use(((err, _req, res, next) => {
    // A response that has already started belongs to Express's final error handler. This handler can only send JSON before headers go out.
    if (res.headersSent) {
        next(err);
        return;
    }
    if (err instanceof URIError || err?.type === "entity.parse.failed") {
        res.status(400).json({ error: "The URL or JSON request body is invalid." });
        return;
    }
    if (err?.type === "entity.too.large") {
        res.status(413).json({ error: "The JSON request body is too large." });
        return;
    }
    console.error("Unexpected API error:", err);
    res.status(500).json({ error: "An unexpected server error occurred." });
}) satisfies express.ErrorRequestHandler);
