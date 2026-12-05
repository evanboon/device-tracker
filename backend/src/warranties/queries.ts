/* Read and maintain warranty records independently of workstation creation. */

import { pool } from "../db/pool.js";

interface WarrantyRecord {
    serviceTag: string;
    warrantyExpiry: string | null;
}

// Project only the catalogue fields. Formatting in PostgreSQL preserves a
// calendar date without passing it through a JavaScript timestamp or time zone.
const columns = `service_tag AS "serviceTag", to_char(warranty_expiry, 'YYYY-MM-DD') AS "warrantyExpiry"`;

/**
 * List every warranty, including entries awaiting a workstation.
 * Input: none.
 * Output: warranty records sorted by service tag. Legacy expiry dates can be null.
 */
export async function listWarranties() {
    return (await pool.query<WarrantyRecord>(`
        SELECT ${columns} FROM public.warranty ORDER BY service_tag
    `)).rows;
}

/**
 * Record a manually entered warranty without requiring a workstation row.
 * Input: a validated service tag and ISO expiry date.
 * Output: the saved service tag and expiry date.
 */
export async function createWarranty(serviceTag: string, warrantyExpiry: string) {
    const result = await pool.query<WarrantyRecord>(`
        INSERT INTO public.warranty (service_tag, warranty_expiry, is_manually_populated)
        VALUES ($1, $2::date, true)
        RETURNING ${columns}
    `, [serviceTag, warrantyExpiry]);
    return result.rows[0]!;
}

/**
 * Correct a warranty expiry and invalidate eligibility that was based on the old date.
 * Input: the exact service tag and a validated ISO expiry date.
 * Output: the saved record, or undefined if the tag has no warranty.
 */
export async function updateWarranty(serviceTag: string, warrantyExpiry: string) {
    // Evaluate the comparison against the row being updated, inside the same
    // statement. NULL counts as different, and a repeated save retains eligibility
    // and the original entry source.
    const result = await pool.query<WarrantyRecord>(`
        UPDATE public.warranty
        SET warranty_expiry = $2::date,
            eligible_replace_date = CASE WHEN warranty_expiry IS DISTINCT FROM $2::date
                THEN NULL ELSE eligible_replace_date END,
            is_manually_populated = is_manually_populated OR warranty_expiry IS DISTINCT FROM $2::date
        WHERE service_tag = $1
        RETURNING ${columns}
    `, [serviceTag, warrantyExpiry]);
    return result.rows[0];
}

export async function deleteWarranty(serviceTag: string) {
    const result = await pool.query("DELETE FROM public.warranty WHERE service_tag = $1", [serviceTag]);
    return result.rowCount === 1;
}
