/* Validate service tags and calendar dates for warranty requests. */

import { InvalidField, readBodyObject, readTag } from "../http/validation.js";

/**
 * Read a warranty body and reject fields controlled by the replacement workflow.
 * Only creation accepts serviceTag in the body. A correction gets it from the URL.
 */
function readWarrantyBody(body: unknown, operation: "create" | "patch") {
    const fields = readBodyObject(body);
    for (const field of Object.keys(fields)) {
        if (field !== "warrantyExpiry" && !(operation === "create" && field === "serviceTag")) {
            throw new InvalidField(field, "This field cannot be set.");
        }
    }
    return fields;
}

/**
 * Require a real calendar date in YYYY-MM-DD form, without time or offset.
 */
function readWarrantyExpiry(value: unknown): string {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) {
        throw new InvalidField("warrantyExpiry", "Enter a valid warranty expiry date in YYYY-MM-DD format.");
    }

    // JavaScript can normalize an impossible day into the next month. Round-trip
    // the date in UTC to reject those values without using the server time zone.
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
        throw new InvalidField("warrantyExpiry", "Enter a valid warranty expiry date in YYYY-MM-DD format.");
    }
    return value;
}

/**
 * Validate both fields required to create a warranty.
 */
export function readWarrantyCreate(body: unknown) {
    const fields = readWarrantyBody(body, "create");
    return { serviceTag: readTag(fields.serviceTag), warrantyExpiry: readWarrantyExpiry(fields.warrantyExpiry) };
}

/**
 * Validate the new expiry for an existing warranty.
 */
export function readWarrantyPatch(body: unknown) {
    return readWarrantyExpiry(readWarrantyBody(body, "patch").warrantyExpiry);
}
