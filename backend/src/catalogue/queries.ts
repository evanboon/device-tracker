/* Read and maintain site, department, and model catalogue records. */

import { pool } from "../db/pool.js";

// Every identifier interpolated into SQL comes from these fixed definitions.
// JSON values are always parameterized and IDs never appear in the writable map.
const catalogues = {
    sites: {
        table: "public.member_centre",
        id: "centre_id",
        fields: { name: "centre_name", code: "site_code", city: "city", provinceState: "province_state", active: "is_active", color: "color" },
        projection: 'centre_id AS id, centre_name AS name, site_code AS code, city, province_state AS "provinceState", is_active AS active, color',
        order: "centre_name, centre_id",
    },
    departments: {
        table: "public.department",
        id: "department_id",
        fields: { name: "department_name" },
        projection: "department_id AS id, department_name AS name",
        order: "department_name, department_id",
    },
    models: {
        table: "public.device_model",
        id: "model_id",
        fields: { name: "model_name", manufacturer: "manufacturer" },
        projection: "model_id AS id, model_name AS name, manufacturer",
        order: "manufacturer, model_name, model_id",
    },
} as const;

export type Catalogue = keyof typeof catalogues;
export type CatalogueInput = Record<string, string | boolean | null>;

/**
 * Load a complete catalogue in display order.
 * Input: a supported catalogue name.
 * Output: an array of site, department, or model records, including inactive sites.
 */
export async function listCatalogue(catalogue: Catalogue) {
    const { table, projection, order } = catalogues[catalogue];
    return (await pool.query(`SELECT ${projection} FROM ${table} ORDER BY ${order}`)).rows;
}

/**
 * Read one catalogue record without changing it.
 * Input: a supported catalogue name and integer ID.
 * Output: the matching record, or undefined if it is absent.
 */
export async function getCatalogueRecord(catalogue: Catalogue, id: number) {
    const config = catalogues[catalogue];
    return (await pool.query(
        `SELECT ${config.projection} FROM ${config.table} WHERE ${config.id} = $1`, [id],
    )).rows[0];
}

/**
 * Build ordered column and value lists from a validated request.
 * Input: a supported catalogue and the supplied fields.
 * Output: trusted column names and corresponding values for SQL parameters.
 */
function writeValues(catalogue: Catalogue, input: CatalogueInput) {
    const fields: Readonly<Record<string, string>> = catalogues[catalogue].fields;
    const entries = Object.entries(input);
    return {
        columns: entries.map(([field]) => {
            const column = fields[field];
            if (!Object.hasOwn(fields, field) || !column) throw new Error("Unexpected catalogue field.");
            return column;
        }),
        values: entries.map(([, value]) => value),
    };
}

/**
 * Insert one catalogue record and read back the database defaults.
 * Input: a supported catalogue and validated create fields.
 * Output: the saved record including its generated ID.
 */
export async function createCatalogueRecord(catalogue: Catalogue, input: CatalogueInput) {
    const { table, projection } = catalogues[catalogue];
    const { columns, values } = writeValues(catalogue, input);
    const placeholders = values.map((_, index) => `$${index + 1}`);
    return (await pool.query(`
        INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders.join(", ")})
        RETURNING ${projection}
    `, values)).rows[0];
}

/**
 * Update only supplied catalogue fields, preserving the record's ID and references.
 * Input: a supported catalogue, integer ID, and validated nonempty patch.
 * Output: the saved record, or undefined if the ID is absent.
 */
export async function updateCatalogueRecord(catalogue: Catalogue, id: number, input: CatalogueInput) {
    const config = catalogues[catalogue];
    const { columns, values } = writeValues(catalogue, input);
    const assignments = columns.map((column, index) => `${column} = $${index + 2}`);
    return (await pool.query(`
        UPDATE ${config.table} SET ${assignments.join(", ")}
        WHERE ${config.id} = $1
        RETURNING ${config.projection}
    `, [id, ...values])).rows[0];
}

export async function deleteCatalogueRecord(catalogue: Catalogue, id: number) {
    const config = catalogues[catalogue];
    const result = await pool.query(`DELETE FROM ${config.table} WHERE ${config.id} = $1`, [id]);
    return result.rowCount === 1;
}
