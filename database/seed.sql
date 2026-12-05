-- Fictional workstation inventory based on the sanitized sample workbook.
-- Load into a fresh development database after the schema migrations.
BEGIN;

INSERT INTO public.department (department_id, department_name) VALUES
    (1, 'Communications'), (2, 'Finance'), (3, 'IT'),
    (4, 'Human Resources'), (5, 'Member Services'), (6, 'Operations'),
    (7, 'Administration'), (8, 'Training');

INSERT INTO public.device_model (model_id, manufacturer, model_name) VALUES
    (1, 'Dell', 'Latitude 5450'), (2, 'Dell', 'Latitude 5440'),
    (3, 'Dell', 'Latitude 5430'), (4, 'Dell', 'Latitude 5420'),
    (5, 'Dell', 'OptiPlex 7020'), (6, 'Dell', 'OptiPlex 7010'),
    (7, 'Dell', 'OptiPlex 7090'), (8, 'Dell', 'Precision 3581'),
    (9, 'Dell', 'Latitude 5550'), (10, 'Dell', 'Latitude 5540');

INSERT INTO public.member_centre (centre_id, centre_name, site_code, city, province_state) VALUES
    (1, 'Winnipeg',  'WIN', 'Winnipeg',  'MB'),
    (2, 'Edmonton',  'EDM', 'Edmonton',  'AB'),
    (3, 'Kelowna',   'KEL', 'Kelowna',   'BC'),
    (4, 'Langley',   'LAN', 'Langley',   'BC'),
    (5, 'Grimsby',   'GRI', 'Grimsby',   'ON'),
    (6, 'Calgary',   'CAL', 'Calgary',   'AB'),
    (7, 'Cambridge', 'CAM', 'Cambridge', 'ON');

CREATE TEMP TABLE seed_devices ON COMMIT DROP AS
WITH site_sizes (centre_id, device_count) AS (
    VALUES (1, 72), (2, 82), (3, 64), (4, 110), (5, 48), (6, 96), (7, 88)
), numbered AS (
    SELECT s.centre_id, s.site_code, slot,
           row_number() OVER (ORDER BY s.centre_id, slot)::int AS device_no
    FROM site_sizes
    JOIN public.member_centre s USING (centre_id)
    CROSS JOIN LATERAL generate_series(1, site_sizes.device_count) AS slots(slot)
), profiles AS (
    SELECT *,
           (ARRAY['Avery', 'Jordan', 'Casey', 'Morgan', 'Taylor', 'Riley', 'Quinn', 'Jamie',
                  'Emery', 'Cameron', 'Skyler', 'Drew', 'Rowan', 'Parker', 'Sam', 'Reese'])
               [1 + (device_no * 7 % 16)] || ' ' ||
           (ARRAY['Example', 'Sample', 'North', 'Lane', 'Reed', 'Rivera', 'Blake', 'Finch',
                  'Vale', 'Park', 'Stone', 'Wells', 'Frost', 'Harper', 'Ellis', 'Brooks', 'Patel'])
               [1 + (device_no * 11 % 17)] AS person,
           CASE
               WHEN device_no % 20 < 2 THEN 'Retired'
               WHEN device_no % 20 < 5 THEN 'Spare'
               WHEN device_no % 20 < 7 THEN 'Needs Review'
               ELSE 'Active'
           END AS status,
           (CURRENT_DATE + make_interval(months => (device_no * 31 % 72) - 36))::date AS warranty_expiry
    FROM numbered
)
SELECT *,
       -- A permuted prefix ensures uniqueness. A hash supplies random-looking letters.
       lpad(((device_no * 613 + 137) % 1000)::text, 3, '0') ||
           translate(substr(md5('workstation-' || device_no), 1, 4), '0123456789abcdef', 'ABCDEFGHIJKLMNOP') AS service_tag,
       (warranty_expiry - interval '3 years')::date AS purchase_date
FROM profiles;

INSERT INTO public.workstation (
    service_tag, workstation_name, centre_id, department_id, model_id, po_number,
    primary_user, assigned_user, status, work_location, last_imaged_date, last_login_date,
    os_version, created_at, updated_at, notes
)
SELECT service_tag,
       site_code || CASE WHEN device_no % 4 = 0 THEN '-DT-' ELSE '-LT-' END || lpad(slot::text, 3, '0'),
       centre_id,
       CASE WHEN status NOT IN ('Spare', 'Retired') AND device_no % 19 <> 0 THEN 1 + device_no * 5 % 8 END,
       CASE WHEN device_no % 43 <> 0 THEN
           CASE WHEN device_no % 4 = 0 THEN 5 + device_no % 3
                ELSE (ARRAY[1, 2, 3, 4, 8, 9, 10])[1 + device_no * 7 % 13 % 7] END
       END,
       'PO-' || (24000 + (device_no - 1) / 6),
       CASE WHEN status = 'Spare' THEN NULL ELSE person END,
       CASE WHEN status IN ('Active', 'Needs Review') AND device_no % 17 <> 0 THEN person END,
       status,
       CASE WHEN status IN ('Spare', 'Retired') OR device_no % 5 < 3 THEN 'Office' ELSE 'Remote' END,
       purchase_date + 7,
       CASE WHEN status <> 'Spare' THEN
           greatest(purchase_date + 7, CURRENT_DATE -
              CASE WHEN status = 'Retired' OR device_no % 13 = 0 THEN 100 + device_no % 250
                   ELSE device_no % 30 END) + time '09:00'
       END,
       CASE WHEN warranty_expiry < CURRENT_DATE - interval '1 year' THEN 'Windows 10 Enterprise 22H2'
            WHEN device_no % 3 = 0 THEN 'Windows 11 Enterprise 23H2'
            ELSE 'Windows 11 Enterprise 24H2' END,
       purchase_date,
       CURRENT_TIMESTAMP,
       CASE WHEN status = 'Needs Review' AND device_no % 3 = 0 THEN 'Confirm current assignment with site IT.' END
FROM seed_devices;

INSERT INTO public.warranty (service_tag, warranty_expiry, eligible_replace_date, is_manually_populated)
SELECT service_tag, warranty_expiry, (warranty_expiry + interval '1 year')::date, device_no % 9 = 0
FROM seed_devices
WHERE device_no % 11 <> 0;

-- Purchase entries that can be matched when a workstation is added later.
INSERT INTO public.warranty (service_tag, warranty_expiry, eligible_replace_date, is_manually_populated)
SELECT lpad(((device_no * 613 + 137) % 1000)::text, 3, '0') ||
           translate(substr(md5('workstation-' || device_no), 1, 4), '0123456789abcdef', 'ABCDEFGHIJKLMNOP'),
       (CURRENT_DATE + interval '3 years')::date, (CURRENT_DATE + interval '4 years')::date, true
FROM generate_series(561, 574) AS purchases(device_no);

INSERT INTO public.replacement_exception (service_tag, reason, added_by, date_flagged)
SELECT service_tag,
       CASE WHEN device_no % 2 = 0 THEN 'Keep until the replacement is ready.'
            ELSE 'Required for legacy software until the next upgrade.' END,
       'Site IT', CURRENT_DATE - 30
FROM seed_devices
WHERE status IN ('Active', 'Needs Review') AND device_no % 17 = 0;

INSERT INTO public.workstation_history (
    service_tag, change_field, old_value, new_value, change_source, changed_by, change_timestamp
)
SELECT w.service_tag, 'assigned_user', NULL, w.assigned_user, 'Manual edit', 'Site IT',
       greatest(d.purchase_date + 7, CURRENT_DATE - 21) + time '10:00'
FROM seed_devices d
JOIN public.workstation w USING (service_tag)
WHERE w.assigned_user IS NOT NULL AND d.device_no % 7 = 0;

SELECT setval('public.department_department_id_seq', max(department_id)) FROM public.department;
SELECT setval('public.device_model_model_id_seq', max(model_id)) FROM public.device_model;
SELECT setval('public.member_centre_centre_id_seq', max(centre_id)) FROM public.member_centre;

COMMIT;
