/* Workstation Validation Logic */
import { statuses } from "./queries.js";
import type { NewWorkstation, Status, WorkstationPatch } from "./queries.js";

import { InvalidField, readBodyObject, readId, readTag, readText } from "../http/validation.js";

/**
 * Check whether a value is one of the statuses supported by the database.
 */
function isStatus(value: unknown): value is Status {
    return statuses.some((status) => status === value);
}

/**
 * Read a required status and report the allowed choices when it is invalid.
 */
export function readStatus(value: unknown): Status {
    if (!isStatus(value)) {
        throw new InvalidField("status", `Choose one of: ${statuses.join(", ")}.`);
    }
    return value;
}

// JSON from a client is untrusted at runtime even in a TypeScript app.
// Build a new object from validated values before passing anything to SQL.
/**
 * Validate the JSON body and return only the fields allowed on creation.
 */
export function readCreateBody(body: unknown): NewWorkstation {
    const fields = readBodyObject(body);
    // Creation accepts manual fields only. Reject misspellings and system
    // fields explicitly so callers know their input would not be saved.
    const allowed = ["serviceTag", "siteId", "status", "departmentId", "assignedUser", "location", "purchaseOrder", "notes"];
    for (const field of Object.keys(fields)) {
        if (!allowed.includes(field)) throw new InvalidField(field, "This field cannot be set on creation.");
    }

    // Require the caller to choose a status even though PostgreSQL has a
    // default. Store missing optional fields as SQL NULL.
    return {
        serviceTag: readTag(fields.serviceTag),
        siteId: readId(fields.siteId, "siteId"),
        status: readStatus(fields.status),
        departmentId: fields.departmentId == null ? null : readId(fields.departmentId, "departmentId"),
        assignedUser: readText(fields.assignedUser, "assignedUser", 100),
        location: readText(fields.location, "location", 30),
        purchaseOrder: readText(fields.purchaseOrder, "purchaseOrder", 50),
        notes: readText(fields.notes, "notes"),
    };
}

/**
 * Validate a partial workstation update and return only the supplied manual fields.
 * Reject an empty patch, system-owned fields, and null for required fields.
 */
export function readPatchBody(body: unknown): WorkstationPatch {
    const fields = readBodyObject(body);
    if (Object.keys(fields).length === 0) {
        throw new InvalidField("body", "Send at least one workstation field to update.");
    }

    const patch: WorkstationPatch = {};
    // Iterate supplied keys so an omitted field stays out of the UPDATE.
    // An explicit null clears an optional field. Blank text also becomes null.
    for (const [field, value] of Object.entries(fields)) {
        switch (field) {
            case "serviceTag": patch.serviceTag = readTag(value); break;
            case "siteId": patch.siteId = readId(value, field); break;
            case "status": patch.status = readStatus(value); break;
            case "departmentId": patch.departmentId = value === null ? null : readId(value, field); break;
            case "assignedUser": patch.assignedUser = readText(value, field, 100); break;
            case "location": patch.location = readText(value, field, 30); break;
            case "purchaseOrder": patch.purchaseOrder = readText(value, field, 50); break;
            case "notes": patch.notes = readText(value, field); break;
            default: throw new InvalidField(field, "This field cannot be updated.");
        }
    }
    return patch;
}
