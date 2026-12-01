/* Workstation Validation Logic */
import { statuses } from "./queries.js";
import type { NewWorkstation, Status, WorkstationPatch } from "./queries.js";

// Validation errors carry the request field all the way to the JSON response.
// Throwing here lets the same field readers serve POST bodies, URL paths,
// and query strings without each route having to build its own error response.
export class InvalidField extends Error {
    /**
     * Create a validation error tied to a specific request field.
     */
    constructor(readonly field: string, message: string) {
        super(message);
    }
}

// Optional text uses null for missing, blank, or whitespace-only input.
// Count Unicode code points to match PostgreSQL's character-length limits.
// Reject NUL here because PostgreSQL cannot store it in a text value.
/**
 * Normalize optional text and enforce its database length limit when supplied.
 */
export function readText(value: unknown, field: string, max?: number): string | null {
    if (value == null) return null;
    if (typeof value !== "string" || value.includes("\0")) {
        throw new InvalidField(field, "Enter valid text.");
    }
    const cleaned = value.trim();
    if (max !== undefined && Array.from(cleaned).length > max) {
        throw new InvalidField(field, `Use at most ${max} characters.`);
    }
    return cleaned || null;
}

/**
 * Validate a service tag for creation or direct lookup while preserving case.
 */
export function readTag(value: unknown): string {
    const tag = readText(value, "serviceTag", 50);
    if (tag === null) throw new InvalidField("serviceTag", "Enter a service tag.");
    // URL clients normalize these two path segments before making a request.
    if (tag === "." || tag === "..") {
        throw new InvalidField("serviceTag", "Enter a service tag other than . or ..");
    }
    return tag;
}

// The reference columns are PostgreSQL integers. Check their range before
// querying. PostgreSQL's foreign keys check whether an ID actually exists.
/**
 * Validate a numeric site or department ID before it reaches PostgreSQL.
 */
export function readId(value: unknown, field: string): number {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 2147483647) {
        throw new InvalidField(field, "Enter a positive integer ID.");
    }
    return value;
}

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

/**
 * Read the fields of a JSON object or report a body validation error.
 */
function readBodyObject(body: unknown): Record<string, unknown> {
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
        throw new InvalidField("body", "Send a JSON object.");
    }
    return body as Record<string, unknown>;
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
