/* Expose warranty catalogue routes under /api. */

import { Router, type ErrorRequestHandler } from "express";
import { DatabaseError } from "pg";
import { InvalidField, readTag } from "../http/validation.js";
import { createWarranty, deleteWarranty, listWarranties, updateWarranty } from "./queries.js";
import { readWarrantyCreate, readWarrantyPatch } from "./validation.js";

export const warrantyRouter = Router();

/**
 * GET /api/warranties
 * List warranties by service tag, including tags with no workstation yet.
 */
warrantyRouter.get("/warranties", async (_req, res) => {
    res.json(await listWarranties());
});

/**
 * POST /api/warranties
 * Create a warranty from its service tag and expiry date. Return 201 when saved.
 */
warrantyRouter.post("/warranties", async (req, res) => {
    const { serviceTag, warrantyExpiry } = readWarrantyCreate(req.body);
    res.status(201).json(await createWarranty(serviceTag, warrantyExpiry));
});

/**
 * PATCH /api/warranties/:serviceTag
 * Correct the expiry for an existing warranty. Return 404 if its tag is absent.
 */
warrantyRouter.patch("/warranties/:serviceTag", async (req, res) => {
    const serviceTag = readTag(req.params.serviceTag);
    const warranty = await updateWarranty(serviceTag, readWarrantyPatch(req.body));
    if (warranty === undefined) {
        res.status(404).json({ error: "Warranty record not found." });
        return;
    }
    res.json(warranty);
});

warrantyRouter.delete("/warranties/:serviceTag", async (req, res) => {
    if (!await deleteWarranty(readTag(req.params.serviceTag))) {
        res.status(404).json({ error: "Warranty record not found." });
        return;
    }
    res.json({ deleted: true });
});

/**
 * Translate warranty validation failures and duplicate tags into HTTP errors.
 * Forward unexpected errors to the app-level handler.
 */
const handleWarrantyError: ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof InvalidField) {
        res.status(400).json({ error: error.message, field: error.field });
        return;
    }
    if (error instanceof DatabaseError && error.code === "23505" && error.constraint === "warranty_service_tag_key") {
        res.status(409).json({ error: "This service tag already has a warranty.", field: "serviceTag" });
        return;
    }
    next(error);
};
warrantyRouter.use(handleWarrantyError);
