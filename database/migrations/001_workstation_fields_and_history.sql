BEGIN;

ALTER TABLE public.workstation
    ADD COLUMN assigned_user varchar(100),
    ADD COLUMN notes text;

-- Existing history rows keep their snapshot columns and have no change_field.
ALTER TABLE public.workstation_history
    ADD COLUMN change_field text,
    ADD COLUMN old_value text,
    ADD COLUMN new_value text,
    ADD COLUMN change_source text;

-- The API can set app.user_name and app.change_source for its transaction.
-- Updates without a supplied actor leave changed_by empty.
CREATE OR REPLACE FUNCTION public.fn_log_workstation_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    INSERT INTO public.workstation_history (
        service_tag, change_field, old_value, new_value, change_source, changed_by,
        change_timestamp
    )
    SELECT NEW.service_tag,
           change.field,
           change.old_value,
           change.new_value,
           COALESCE(NULLIF(btrim(current_setting('app.change_source', true)), ''), 'Unknown'),
           NULLIF(btrim(current_setting('app.user_name', true)), ''),
           statement_timestamp()
    FROM (VALUES
        ('workstation_name', OLD.workstation_name::text, NEW.workstation_name::text),
        ('centre_id', OLD.centre_id::text, NEW.centre_id::text),
        ('department_id', OLD.department_id::text, NEW.department_id::text),
        ('assigned_user', OLD.assigned_user::text, NEW.assigned_user::text),
        ('primary_user', OLD.primary_user::text, NEW.primary_user::text),
        ('status', OLD.status::text, NEW.status::text),
        ('work_location', OLD.work_location::text, NEW.work_location::text),
        ('po_number', OLD.po_number::text, NEW.po_number::text),
        ('notes', OLD.notes, NEW.notes)
    ) AS change(field, old_value, new_value)
    WHERE change.old_value IS DISTINCT FROM change.new_value;

    RETURN NEW;
END;
$$;

COMMIT;
