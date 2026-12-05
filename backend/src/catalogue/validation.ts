/* Validate catalogue IDs and allow only editable catalogue fields. */

import { InvalidField, readBodyObject, readId, readText } from "../http/validation.js";
import type { Catalogue, CatalogueInput } from "./queries.js";

type FieldRule = { max: number; nullable?: boolean; pattern?: RegExp } | { boolean: true };
const rules: Record<Catalogue, Readonly<Record<string, FieldRule>>> = {
    sites: {
        name: { max: 50 },
        code: { max: 10 },
        city: { max: 100, nullable: true },
        provinceState: { max: 50, nullable: true },
        active: { boolean: true },
        color: { max: 7, nullable: true, pattern: /^#[0-9A-Fa-f]{6}$/ },
    },
    departments: { name: { max: 50 } },
    models: { name: { max: 50 }, manufacturer: { max: 50 } },
};

const requiredFields: Record<Catalogue, readonly string[]> = {
    sites: ["name", "code"],
    departments: ["name"],
    models: ["name", "manufacturer"],
};

/**
 * Convert a URL segment to a positive PostgreSQL integer ID.
 */
export function readCatalogueId(value: unknown): number {
    if (typeof value !== "string" || !/^\d+$/.test(value)) {
        throw new InvalidField("id", "Enter a positive integer ID.");
    }
    return readId(Number(value), "id");
}

/**
 * Validate a create or patch body using the catalogue's field rules.
 * Omitted patch fields retain their values. Only nullable text can be cleared.
 */
export function readCatalogueBody(catalogue: Catalogue, body: unknown, operation: "create" | "patch"): CatalogueInput {
    const raw = readBodyObject(body);
    const input: CatalogueInput = {};
    for (const [field, value] of Object.entries(raw)) {
        const rule = rules[catalogue][field];
        if (!Object.hasOwn(rules[catalogue], field) || !rule) {
            throw new InvalidField(field, "This field cannot be set.");
        }
        if ("boolean" in rule) {
            if (typeof value !== "boolean") throw new InvalidField(field, "Enter true or false.");
            input[field] = value;
        } else {
            const text = readText(value, field, rule.max);
            if (text === null && !rule.nullable) throw new InvalidField(field, "Enter a value.");
            if (text !== null && rule.pattern && !rule.pattern.test(text)) {
                throw new InvalidField(field, "Enter a hex color such as #B8C8E3.");
            }
            input[field] = text;
        }
    }

    if (operation === "patch" && Object.keys(input).length === 0) {
        throw new InvalidField("body", "Send at least one catalogue field to update.");
    }
    if (operation === "create") {
        for (const field of requiredFields[catalogue]) {
            if (!Object.hasOwn(input, field)) throw new InvalidField(field, "Enter a value.");
        }
    }
    return input;
}
