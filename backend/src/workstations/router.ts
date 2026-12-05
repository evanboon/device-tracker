/* Workstation API Handlers */

import { Router } from "express";
import { DatabaseError } from "pg";
import {
    createWorkstation, deleteWorkstation, getOptions, getWorkstation, getWorkstationHistory,
    listWorkstations, sortColumns, updateWorkstation,
} from "./queries.js";
import {
    readCreateBody, readPatchBody, readStatus,
} from "./validation.js";

import { InvalidField, readId, readTag, readText } from "../http/validation.js";

export const workstationRouter = Router();

// The add form can fetch its lookup choices in one request. Site rows include
// their active flag so the caller can decide how to present inactive sites.
/**
 * GET /api/workstation-options
 * Return the choices used by the create form.
 * List sites with their active flag, departments, and allowed statuses.
 */
workstationRouter.get("/workstation-options", async (_req, res) => {
    res.json(await getOptions());
});

// POST /api/workstations creates one workstation. The response includes the
// saved record and a Location header that clients can GET to open it again.
/**
 * POST /api/workstations
 * Create a workstation and return the saved record with its detail URL.
 * Return 201 with a Location header that clients can GET to open the record.
 */
workstationRouter.post("/workstations", async (req, res) => {
    const input = readCreateBody(req.body);
    // PostgreSQL checks reference IDs and tag uniqueness during the insert.
    // The error middleware below translates those failures for the caller.
    const workstation = await createWorkstation(input);
    // Encode the tag as one path segment so spaces and reserved URL
    // characters in a valid stored tag survive the round trip.
    res.location(`/api/workstations/${encodeURIComponent(input.serviceTag)}`)
        .status(201).json(workstation);
});

// GET /api/workstations serves both the full inventory and site-specific
// views. Optional query parameters narrow or sort the same result set.
/**
 * GET /api/workstations
 * List inventory using the requested search, filters, and sort order.
 * Combine q, siteId, and status. Use sort and direction to order the results.
 */
workstationRouter.get("/workstations", async (req, res) => {
    const { q, siteId, status, sort = "serviceTag", direction = "asc" } = req.query;
    // Validate the sort key and direction before they are used to choose
    // SQL syntax. Object.hasOwn limits keys to the explicit sort map.
    if (typeof sort !== "string" || !Object.hasOwn(sortColumns, sort)) {
        throw new InvalidField("sort", "Choose serviceTag, name, site, or status.");
    }
    if (direction !== "asc" && direction !== "desc") {
        throw new InvalidField("direction", "Choose asc or desc.");
    }
    if (siteId !== undefined && (typeof siteId !== "string" || !/^\d+$/.test(siteId))) {
        throw new InvalidField("siteId", "Enter a positive integer ID.");
    }

    // Query parameters arrive as strings. Convert only the site ID and combine
    // every supplied filter. With no status filter, retired devices are included.
    res.json(await listWorkstations({
        q: readText(q, "q"),
        siteId: siteId === undefined ? null : readId(Number(siteId), "siteId"),
        status: status === undefined ? null : readStatus(status),
        sort: sort as keyof typeof sortColumns,
        direction,
    }));
});

// GET /api/workstations/:serviceTag opens a single saved record. A valid
// tag with no matching row is a 404. Missing optional data is still a 200.
/**
 * GET /api/workstations/:serviceTag
 * Open one workstation by its case-sensitive service tag.
 * Return 404 for an absent workstation. Optional details can be null in a 200 response.
 */
workstationRouter.get("/workstations/:serviceTag", async (req, res) => {
    // Direct lookup uses the stored tag's case, just like the primary key.
    const workstation = await getWorkstation(readTag(req.params.serviceTag));
    if (workstation === undefined) {
        res.status(404).json({ error: "Workstation not found." });
        return;
    }
    res.json(workstation);
});

/**
 * PATCH /api/workstations/:serviceTag
 * Update the supplied manual fields and return the saved workstation.
 * Record field changes in the same transaction. Return 404 for an absent tag.
 */
workstationRouter.patch("/workstations/:serviceTag", async (req, res) => {
    const serviceTag = readTag(req.params.serviceTag);
    const patch = readPatchBody(req.body);
    const workstation = await updateWorkstation(serviceTag, patch);
    if (workstation === undefined) {
        res.status(404).json({ error: "Workstation not found." });
        return;
    }
    res.json(workstation);
});

/**
 * GET /api/workstations/:serviceTag/history
 * Return a workstation's history newest first, including site names when available.
 * Return an empty array for an existing workstation with no history, or 404 for an absent tag.
 */
workstationRouter.get("/workstations/:serviceTag/history", async (req, res) => {
    const history = await getWorkstationHistory(readTag(req.params.serviceTag));
    if (history === undefined) {
        res.status(404).json({ error: "Workstation not found." });
        return;
    }
    res.json(history);
});

workstationRouter.delete("/workstations/:serviceTag", async (req, res) => {
    if (!await deleteWorkstation(readTag(req.params.serviceTag))) {
        res.status(404).json({ error: "Workstation not found." });
        return;
    }
    res.json({ deleted: true });
});

// Express forwards rejected async handlers here. Unexpected errors go to the
// app-level handler, which logs details without sending them to the caller.
/**
 * Translate known workstation errors into field-specific HTTP responses.
 * Pass unexpected errors to the app-level error handler.
 */
workstationRouter.use(((err, _req, res, next) => {
    if (err instanceof InvalidField) {
        res.status(400).json({ error: err.message, field: err.field });
        return;
    }
    // PostgreSQL exposes stable error codes and constraint names. Match
    // both so each known conflict can point to the relevant request field,
    // even when another request changes the data during the write.
    if (err instanceof DatabaseError) {
        if (err.code === "23505" && err.constraint === "workstation_pkey") {
            res.status(409).json({ error: "This service tag is already in use.", field: "serviceTag" });
            return;
        }
        if (err.code === "23503" && err.constraint === "fk_workstation_centre") {
            res.status(400).json({ error: "Choose an existing site.", field: "siteId" });
            return;
        }
        if (err.code === "23503" && err.constraint === "fk_workstation_department") {
            res.status(400).json({ error: "Choose an existing department.", field: "departmentId" });
            return;
        }
    }
    next(err);
}) satisfies import("express").ErrorRequestHandler);
