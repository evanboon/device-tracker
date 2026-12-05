/* Workstation DB Queries */

import { pool } from "../db/pool.js";
import { InvalidField } from "../http/validation.js";

// Keep these choices aligned with PostgreSQL's chk_workstation_status.
// The options route returns this list and the request validator uses it.
export const statuses = ["Active", "Spare", "Needs Review", "Retired"] as const;
export type Status = (typeof statuses)[number];

// Public sort names map to fixed SQL expressions. The router accepts only
// these keys before this module puts the corresponding SQL into ORDER BY.
export const sortColumns = {
    serviceTag: "w.service_tag",
    name: "w.workstation_name",
    site: "s.centre_name",
    status: "w.status",
} as const;

type Sort = keyof typeof sortColumns;

// The router supplies this shape after checking the request. Keep the
// write fields explicit. The read projection below also includes system data.
export interface NewWorkstation {
    serviceTag: string;
    siteId: number;
    status: Status;
    departmentId: number | null;
    assignedUser: string | null;
    location: string | null;
    purchaseOrder: string | null;
    notes: string | null;
}

export type WorkstationPatch = Partial<NewWorkstation>;

// Fixed column names for the manual fields accepted by PATCH. Request values
// travel separately as SQL parameters.
const patchColumns: Record<keyof WorkstationPatch, string> = {
    serviceTag: "service_tag",
    siteId: "centre_id",
    status: "status",
    departmentId: "department_id",
    assignedUser: "assigned_user",
    location: "work_location",
    purchaseOrder: "po_number",
    notes: "notes",
};

// Workstation routes share the same response shape. Optional relationships
// use LEFT JOIN so a workstation is still returned when those rows are absent.
// SQL aliases translate the database's snake_case into API field names.
// Each optional related object is null when its corresponding row is absent.
const columns = `
    w.service_tag AS "serviceTag", w.workstation_name AS name, w.status,
    w.assigned_user AS "assignedUser", w.primary_user AS "primaryUser",
    w.work_location AS location, w.po_number AS "purchaseOrder", w.notes,
    w.last_imaged_date::text AS "lastImagedDate", w.last_login_date AS "lastLoginDate",
    w.os_version AS "osVersion", w.created_at AS "createdAt", w.updated_at AS "updatedAt",
    json_build_object('id', s.centre_id, 'name', s.centre_name, 'code', s.site_code) AS site,
    CASE WHEN d.department_id IS NOT NULL THEN
        json_build_object('id', d.department_id, 'name', d.department_name)
    END AS department,
    CASE WHEN m.model_id IS NOT NULL THEN
        json_build_object('id', m.model_id, 'manufacturer', m.manufacturer, 'name', m.model_name)
    END AS model,
    CASE WHEN wa.warranty_id IS NOT NULL THEN
        json_build_object('expiry', wa.warranty_expiry, 'eligibleDate', wa.eligible_replace_date,
                          'manuallyPopulated', wa.is_manually_populated)
    END AS warranty,
    CASE WHEN re.exception_id IS NOT NULL THEN
        json_build_object('reason', re.reason, 'addedBy', re.added_by, 'dateFlagged', re.date_flagged)
    END AS "replacementException"
`;

// Every workstation must have a site. The other relationships are optional.
// Warranty and replacement exceptions each have at most one row per tag,
// so joining them leaves one result row per workstation.
const joins = `
    JOIN public.member_centre s ON s.centre_id = w.centre_id
    LEFT JOIN public.department d ON d.department_id = w.department_id
    LEFT JOIN public.device_model m ON m.model_id = w.model_id
    LEFT JOIN public.warranty wa ON wa.service_tag = w.service_tag
    LEFT JOIN public.replacement_exception re ON re.service_tag = w.service_tag
`;

/**
 * Load the choices used by the create form.
 * Input: none.
 * Output: site and department rows sorted by display name, plus the allowed statuses.
 */
export async function getOptions() {
    // Sites and departments are independent lookups. Run both in parallel
    // and sort each by its display name for the add form.
    const [sites, departments] = await Promise.all([
        pool.query(`SELECT centre_id AS id, centre_name AS name, site_code AS code,
                           is_active AS active, color FROM public.member_centre ORDER BY centre_name`),
        pool.query("SELECT department_id AS id, department_name AS name FROM public.department ORDER BY department_name"),
    ]);
    return { sites: sites.rows, departments: departments.rows, statuses };
}

/**
 * Insert a workstation and return its record in the shared API shape.
 * Input: service tag, site ID, status, and optional department ID, assigned user, location, purchase order, and notes.
 * Output: the inserted workstation joined with its site and any available optional details.
 */
export async function createWorkstation(input: NewWorkstation) {
    // RETURNING gives the outer query the inserted row in this same statement.
    // The primary key and foreign keys also protect concurrent requests.
    // Every value goes through a numbered placeholder. The saved row then
    // goes through the shared read projection to match a later detail GET.
    const result = await pool.query(`
        WITH inserted AS (
            INSERT INTO public.workstation (
                service_tag, centre_id, status, department_id, assigned_user, work_location, po_number, notes
            )
            SELECT $1, centre_id, $3, $4, $5, $6, $7, $8
            FROM public.member_centre
            WHERE centre_id = $2 AND is_active
            FOR SHARE
            RETURNING *
        )
        SELECT ${columns} FROM inserted w ${joins}
    `, [
        input.serviceTag, input.siteId, input.status, input.departmentId,
        input.assignedUser, input.location, input.purchaseOrder, input.notes,
    ]);
    // The site row lock prevents deactivation between the eligibility check
    // and the insert. A missing or inactive site produces no inserted row.
    if (result.rows[0] === undefined) {
        throw new InvalidField("siteId", "Choose an existing, active site.");
    }
    return result.rows[0];
}

/**
 * Read inventory in a stable order.
 * Input: optional search text, site ID, and status, plus a sort key and direction.
 * Output: an array of matching workstations with related details, or an empty array.
 */
export async function listWorkstations(filters: {
    q: string | null;
    siteId: number | null;
    status: Status | null;
    sort: Sort;
    direction: "asc" | "desc";
}) {
    // strpos treats characters such as % and _ literally. All filter values
    // are parameters. Only fixed sort expressions and directions enter the SQL.
    // A null filter parameter leaves that condition open. Supplied filters
    // are joined with AND, so search results stay within the requested site
    // and status. Service tag breaks ties when the selected sort values match.
    const result = await pool.query(`
        SELECT ${columns} FROM public.workstation w ${joins}
        WHERE ($1::integer IS NULL OR w.centre_id = $1)
          AND ($2::text IS NULL OR w.status = $2)
          AND ($3::text IS NULL OR strpos(lower(concat_ws(' ',
                w.service_tag, w.workstation_name, w.assigned_user, m.manufacturer, m.model_name
              )), lower($3)) > 0)
        ORDER BY ${sortColumns[filters.sort]} ${filters.direction} NULLS LAST, w.service_tag
    `, [filters.siteId, filters.status, filters.q]);
    return result.rows;
}

/**
 * Read one workstation by its exact service tag.
 * Input: the case-sensitive service tag.
 * Output: the workstation with related details, or undefined if the tag is absent.
 */
export async function getWorkstation(serviceTag: string) {
    // The primary key guarantees at most one matching row. An empty result
    // leaves rows[0] undefined, which the router turns into a 404.
    const result = await pool.query(`
        SELECT ${columns} FROM public.workstation w ${joins} WHERE w.service_tag = $1
    `, [serviceTag]);
    return result.rows[0];
}

/**
 * Update a workstation and let the database trigger record its field changes.
 * Input: the exact service tag and a validated, nonempty patch of manual fields.
 * Output: the updated workstation with related details, or undefined if the tag is absent.
 */
export async function updateWorkstation(serviceTag: string, patch: WorkstationPatch) {
    const fields = Object.keys(patch) as (keyof WorkstationPatch)[];
    // $1 is reserved for the tag. Each supplied field gets its own placeholder.
    // Omitted fields stay out of SET, so concurrent edits to different fields
    // can both survive. PostgreSQL writes explicit null values as SQL NULL.
    const assignments = fields.map((field, index) => `${patchColumns[field]} = $${index + 2}`);
    const values = fields.map((field) => patch[field]);

    // A transaction and its local settings belong to one connection. Use
    // the same client throughout so the trigger sees the source. The API has
    // no authenticated actor yet, so explicitly leave the actor empty.
    const client = await pool.connect();
    let discardClient = false;
    try {
        await client.query("BEGIN");
        if (patch.siteId !== undefined) {
            // Serialize two transfers of this workstation before deciding
            // whether this is a new assignment. Existing inactive assignments
            // can be saved unchanged or transferred to an active site.
            const current = await client.query<{ centre_id: number }>(
                "SELECT centre_id FROM public.workstation WHERE service_tag = $1 FOR UPDATE", [serviceTag],
            );
            if (!current.rows[0]) {
                await client.query("COMMIT");
                return undefined;
            }
            if (current.rows[0].centre_id !== patch.siteId) {
                // FOR SHARE conflicts with changes to is_active until commit.
                const destination = await client.query(
                    "SELECT 1 FROM public.member_centre WHERE centre_id = $1 AND is_active FOR SHARE", [patch.siteId],
                );
                if (!destination.rowCount) {
                    throw new InvalidField("siteId", "Choose an existing, active site.");
                }
            }
        }
        await client.query("SELECT set_config('app.change_source', 'Manual edit', true), set_config('app.user_name', '', true)");
        let result = await client.query(`
            WITH updated AS (
                UPDATE public.workstation
                SET ${assignments.join(", ")}
                WHERE service_tag = $1
                RETURNING *
            )
            SELECT ${columns} FROM updated w ${joins}
        `, [serviceTag, ...values]);
        if (result.rowCount && patch.serviceTag !== undefined && patch.serviceTag !== serviceTag) {
            // History and replacement holds follow the workstation through their foreign keys.
            // Warranty rows are independent and continue to match by their own service tag.
            await client.query(`
                INSERT INTO public.workstation_history
                    (service_tag, change_field, old_value, new_value, change_source, change_timestamp)
                VALUES ($1::varchar, 'service_tag', $2, $1::varchar, 'Manual edit', statement_timestamp())
            `, [patch.serviceTag, serviceTag]);
            // Read again after PostgreSQL has cascaded the tag to the related rows.
            result = await client.query(`
                SELECT ${columns}
                FROM public.workstation w ${joins}
                WHERE w.service_tag = $1
            `, [patch.serviceTag]);
        }
        // The history trigger skips unchanged field values. The separate
        // updated_at trigger still refreshes that timestamp on a repeated save.
        await client.query("COMMIT");
        return result.rows[0];
    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch (rollbackError) {
            // Keep the original error for the HTTP handler and discard a
            // connection whose transaction state could not be restored.
            discardClient = true;
            console.error("Workstation update rollback failed:", rollbackError);
        }
        throw error;
    } finally {
        client.release(discardClient);
    }
}

/**
 * Read a workstation's audit history in reverse chronological order.
 * Input: the exact service tag.
 * Output: an array of changes and legacy snapshots, or undefined if the tag is absent.
 */
export async function getWorkstationHistory(serviceTag: string) {
    // Start from the workstation so one statement can distinguish a missing
    // tag from an existing tag with zero entries. history_id breaks timestamp ties.
    // The trigger stores site IDs as text. Keep those values and resolve names
    // from the current site catalogue, which may have been renamed since the edit.
    const result = await pool.query(`
        SELECT COALESCE((
            SELECT json_agg(json_build_object(
                'id', h.history_id,
                'field', h.change_field,
                'oldValue', h.old_value,
                'newValue', h.new_value,
                'source', h.change_source,
                'actor', h.changed_by,
                'changedAt', h.change_timestamp,
                'oldSiteName', old_site.centre_name,
                'newSiteName', new_site.centre_name,
                'previousSnapshot', CASE WHEN h.change_field IS NULL THEN
                    json_build_object('name', h.previous_workstation_name,
                                      'primaryUser', h.previous_user,
                                      'status', h.previous_status,
                                      'location', h.previous_location)
                END
            ) ORDER BY h.change_timestamp DESC, h.history_id DESC)
            FROM public.workstation_history h
            LEFT JOIN public.member_centre old_site
                ON h.change_field = 'centre_id' AND old_site.centre_id::text = h.old_value
            LEFT JOIN public.member_centre new_site
                ON h.change_field = 'centre_id' AND new_site.centre_id::text = h.new_value
            WHERE h.service_tag = w.service_tag
        ), '[]'::json) AS history
        FROM public.workstation w
        WHERE w.service_tag = $1
    `, [serviceTag]);
    return result.rows[0]?.history;
}

export async function deleteWorkstation(serviceTag: string) {
    const result = await pool.query("DELETE FROM public.workstation WHERE service_tag = $1", [serviceTag]);
    return result.rowCount === 1;
}
