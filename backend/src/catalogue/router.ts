/* Expose site, department, and model catalogue routes under /api. */

import { Router, type ErrorRequestHandler, type RequestHandler } from "express";
import { DatabaseError } from "pg";
import { InvalidField } from "../http/validation.js";
import {
    createCatalogueRecord, deleteCatalogueRecord, getCatalogueRecord, listCatalogue, updateCatalogueRecord,
    type Catalogue,
} from "./queries.js";
import { readCatalogueBody, readCatalogueId } from "./validation.js";

export const catalogueRouter = Router();

const duplicateFields: Readonly<Record<string, "name" | "code">> = {
    member_centre_centre_name_key: "name",
    member_centre_site_code_key: "code",
    department_department_name_key: "name",
    device_model_model_name_key: "name",
};

/**
 * Make a collection handler that returns a catalogue array in display order.
 */
function list(catalogue: Catalogue): RequestHandler {
    /** Send the ordered collection as JSON. */
    return async function listRecords(_req, res) {
        res.json(await listCatalogue(catalogue));
    };
}

/**
 * Make an item handler that validates its URL ID and returns the record or 404.
 */
function get(catalogue: Catalogue): RequestHandler {
    /** Read an item using the numeric ID from the route. */
    return async function getRecord(req, res) {
        const row = await getCatalogueRecord(catalogue, readCatalogueId(req.params.id));
        if (row === undefined) {
            res.status(404).json({ error: "Catalogue record not found." });
            return;
        }
        res.json(row);
    };
}

/**
 * Make a create handler that validates the body and returns 201 with an item URL.
 */
function create(catalogue: Catalogue): RequestHandler {
    /** Insert a validated item and publish its canonical API path. */
    return async function createRecord(req, res) {
        const row = await createCatalogueRecord(catalogue, readCatalogueBody(catalogue, req.body, "create"));
        res.location(`/api/${catalogue}/${row.id}`).status(201).json(row);
    };
}

/**
 * Make a patch handler that updates supplied fields and returns the record or 404.
 */
function update(catalogue: Catalogue): RequestHandler {
    /** Save a nonempty patch and return the resulting item. */
    return async function updateRecord(req, res) {
        const id = readCatalogueId(req.params.id);
        const row = await updateCatalogueRecord(catalogue, id, readCatalogueBody(catalogue, req.body, "patch"));
        if (row === undefined) {
            res.status(404).json({ error: "Catalogue record not found." });
            return;
        }
        res.json(row);
    };
}

/**
 * GET /api/sites
 * List all sites by name, including inactive sites for historical inventory.
 */
catalogueRouter.get("/sites", list("sites"));

/**
 * GET /api/sites/:id
 * Read a site with its location and active flag.
 */
catalogueRouter.get("/sites/:id", get("sites"));

/**
 * POST /api/sites
 * Create a site from its name, code, and optional location and active flag.
 */
catalogueRouter.post("/sites", create("sites"));

/**
 * PATCH /api/sites/:id
 * Edit site details or change its active flag without breaking workstation references.
 */
catalogueRouter.patch("/sites/:id", update("sites"));

/**
 * GET /api/departments
 * List department names and IDs.
 */
catalogueRouter.get("/departments", list("departments"));

/**
 * GET /api/departments/:id
 * Read a department by ID.
 */
catalogueRouter.get("/departments/:id", get("departments"));

/**
 * POST /api/departments
 * Create a department with a unique name.
 */
catalogueRouter.post("/departments", create("departments"));

/**
 * PATCH /api/departments/:id
 * Rename a department while preserving its existing workstation links.
 */
catalogueRouter.patch("/departments/:id", update("departments"));

/**
 * GET /api/models
 * List model IDs and names, grouped in manufacturer order.
 */
catalogueRouter.get("/models", list("models"));

/**
 * GET /api/models/:id
 * Read one model with its manufacturer and name.
 */
catalogueRouter.get("/models/:id", get("models"));

/**
 * POST /api/models
 * Add a model and manufacturer to the catalogue.
 */
catalogueRouter.post("/models", create("models"));

/**
 * PATCH /api/models/:id
 * Edit a model name or manufacturer while preserving its ID and workstation links.
 */
catalogueRouter.patch("/models/:id", update("models"));

for (const catalogue of ["sites", "departments", "models"] as const) {
    catalogueRouter.delete(`/${catalogue}/:id`, async (req, res) => {
        if (!await deleteCatalogueRecord(catalogue, readCatalogueId(req.params.id))) {
            res.status(404).json({ error: "Catalogue record not found." });
            return;
        }
        res.json({ deleted: true });
    });
}

/**
 * Translate invalid fields and catalogue uniqueness conflicts into JSON errors.
 * Forward unexpected database errors to the shared Express error handler.
 */
const handleCatalogueError: ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof InvalidField) {
        res.status(400).json({ error: error.message, field: error.field });
        return;
    }
    if (error instanceof DatabaseError && error.code === "23505" && error.constraint) {
        const field = duplicateFields[error.constraint];
        if (field) {
            res.status(409).json({ error: `This ${field} is already in use.`, field });
            return;
        }
    }
    if (error instanceof DatabaseError && error.code === "23503" && error.constraint === "fk_workstation_centre") {
        res.status(409).json({ error: "This site still has workstations. Move them to another site before deleting it." });
        return;
    }
    next(error);
};
catalogueRouter.use(handleCatalogueError);
