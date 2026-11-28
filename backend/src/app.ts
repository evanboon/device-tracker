import express from "express";
import helmet from "helmet";
import { pool } from "./db/pool.js";

export const app = express();

// Middleware
app.use(helmet()); //Handles HTTP security-related headers
app.use(express.json());

// App health check
app.get("/api/health", (req, res) => {
    res.json({
        status: "ok"
    });
});

// DB health check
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