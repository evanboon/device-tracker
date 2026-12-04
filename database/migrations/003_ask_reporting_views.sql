-- Reporting views and a read-only role for the Ask feature (T13, R12, S3).
--
-- The Ask feature turns a plain-English question into one SQL SELECT. That
-- SELECT runs as itdt_ai_reader, which can read these views and nothing else:
-- no base tables, no INSERT, UPDATE or DELETE. The views run with their
-- owner's rights (the default), so the role needs no grants on the tables.
--
-- Run as admin. Set the role's password separately, for example in pgAdmin:
--   ALTER ROLE itdt_ai_reader PASSWORD '...';

BEGIN;

CREATE SCHEMA IF NOT EXISTS ask;

-- One row per workstation, with its lookups joined and a lifecycle label.
-- The lifecycle rules match the Inventory screen.
CREATE OR REPLACE VIEW ask.workstations AS
SELECT w.service_tag,
       w.workstation_name,
       w.status,
       w.primary_user,
       w.assigned_user,
       w.work_location,
       w.os_version,
       w.po_number,
       w.last_imaged_date,
       w.last_login_date,
       mc.centre_name                  AS site_name,
       mc.site_code,
       mc.city                         AS site_city,
       mc.province_state               AS site_province_state,
       d.department_name,
       m.manufacturer,
       m.model_name,
       wa.warranty_expiry,
       wa.eligible_replace_date,
       (re.service_tag IS NOT NULL)    AS replacement_on_hold,
       re.reason                       AS replacement_hold_reason,
       CASE
           WHEN w.status = 'Retired'                       THEN 'retired'
           WHEN re.service_tag IS NOT NULL                 THEN 'on_hold'
           WHEN wa.eligible_replace_date <= CURRENT_DATE   THEN 'due_for_replacement'
           WHEN wa.warranty_expiry IS NULL                 THEN 'no_warranty_date'
           WHEN wa.warranty_expiry < CURRENT_DATE          THEN 'out_of_warranty'
           ELSE 'in_warranty'
       END                             AS lifecycle,
       w.created_at,
       w.updated_at
FROM public.workstation w
JOIN      public.member_centre mc ON mc.centre_id = w.centre_id
LEFT JOIN public.department d     ON d.department_id = w.department_id
LEFT JOIN public.device_model m   ON m.model_id = w.model_id
LEFT JOIN public.warranty wa      ON wa.service_tag = w.service_tag
LEFT JOIN LATERAL (
    SELECT r.service_tag, r.reason
    FROM public.replacement_exception r
    WHERE r.service_tag = w.service_tag
    ORDER BY r.date_flagged DESC
    LIMIT 1
) re ON true;

CREATE OR REPLACE VIEW ask.sites AS
SELECT centre_name AS site_name, site_code, city, province_state, is_active
FROM public.member_centre;

CREATE OR REPLACE VIEW ask.workstation_changes AS
SELECT h.service_tag,
       h.change_timestamp,
       h.change_field,
       h.old_value,
       h.new_value,
       h.change_source,
       h.changed_by
FROM public.workstation_history h;

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'itdt_ai_reader') THEN
        CREATE ROLE itdt_ai_reader LOGIN;
    END IF;
END
$$;

GRANT CONNECT ON DATABASE device_tracker TO itdt_ai_reader;
GRANT USAGE ON SCHEMA ask TO itdt_ai_reader;
GRANT SELECT ON ask.workstations, ask.sites, ask.workstation_changes TO itdt_ai_reader;

-- Keep the role out of the base tables even if someone later grants to PUBLIC.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM itdt_ai_reader;
ALTER ROLE itdt_ai_reader SET default_transaction_read_only = on;
ALTER ROLE itdt_ai_reader SET statement_timeout = '5s';
ALTER ROLE itdt_ai_reader SET search_path = ask;

COMMIT;
