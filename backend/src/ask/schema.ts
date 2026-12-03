/* Describe the reporting views that Ask may query. This text is sent to the LLM. */

// Only names, types and allowed values go to the LLM. No inventory rows or
// personal data leave the server (S3).
export const VIEW_DESCRIPTION = `
Schema "ask" (PostgreSQL 17). These are the only relations you may read.

ask.workstations: one row per workstation (computer) in the IT inventory.
  service_tag text          -- unique hardware serial, e.g. 'ABC1234'
  workstation_name text     -- hostname, e.g. 'LAN-LT-001A' (nullable)
  status text               -- one of 'Active', 'Spare', 'Needs Review', 'Retired'
  primary_user text         -- person the device belongs to (nullable)
  assigned_user text        -- person currently using it (nullable)
  work_location text        -- free text such as 'Office', 'Hybrid', 'Remote', 'Desk 12' (nullable)
  os_version text
  po_number text
  last_imaged_date date
  last_login_date timestamp
  site_name text            -- member centre name, e.g. 'Calgary Centre'
  site_code text            -- short site code, e.g. 'CGY', 'LAN', 'WPG'
  site_city text
  site_province_state text
  department_name text      -- nullable
  manufacturer text         -- e.g. 'Dell', 'Lenovo' (nullable)
  model_name text           -- e.g. 'Latitude 5420', 'ThinkPad T14 Gen 5' (nullable)
  warranty_expiry date      -- nullable
  eligible_replace_date date -- date the device becomes eligible for replacement (nullable)
  replacement_on_hold boolean
  replacement_hold_reason text
  lifecycle text            -- one of 'in_warranty', 'out_of_warranty', 'due_for_replacement',
                            -- 'on_hold', 'no_warranty_date', 'retired'
  created_at timestamp
  updated_at timestamp

ask.sites: one row per member centre (site).
  site_name text, site_code text, city text, province_state text, is_active boolean

ask.workstation_changes: change history, one row per changed field.
  service_tag text, change_timestamp timestamp, change_field text,
  old_value text, new_value text, change_source text, changed_by text
`.trim();

export const SYSTEM_PROMPT = `You translate IT staff questions about their workstation inventory into one PostgreSQL SELECT statement.

${VIEW_DESCRIPTION}

Rules:
- Write exactly one SELECT (a WITH ... SELECT is fine). No semicolons, no comments.
- Read only the three ask.* views above. Never reference other schemas, tables or functions that change data.
- "In service" means status <> 'Retired'. Leave retired devices out unless the question asks about them.
- Match names and models case-insensitively with ILIKE, and match sites by site_name, site_code or site_city.
- When the answer is a list of workstations, include service_tag, workstation_name, status, site_code and any columns the question is about, ordered sensibly. Return at most 200 rows.
- When the answer is a number or a breakdown, return a count or a GROUP BY with clear column aliases.
- Use CURRENT_DATE for anything relative to today.
- If the question asks to add, change, delete, move or retire anything, set kind to "refuse" and explain that Ask is read-only and changes are made on the Inventory screen.
- If the question cannot be answered from these views, set kind to "refuse" and say what is missing.
- explanation: one short plain-English sentence describing what the query returns.`;
