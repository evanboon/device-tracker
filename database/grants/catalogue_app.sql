-- Run as the owner of these catalogue tables and sequences.
-- The application role must already exist and have its workstation permissions.
BEGIN;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    public.member_centre,
    public.department,
    public.device_model
TO device_tracker_app;

-- INSERT uses the table defaults to generate catalogue IDs.
GRANT USAGE ON SEQUENCE
    public.member_centre_centre_id_seq,
    public.department_department_id_seq,
    public.device_model_model_id_seq
TO device_tracker_app;

COMMIT;
