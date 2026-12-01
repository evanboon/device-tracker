BEGIN;

-- Purchasing can record a warranty before the workstation is entered.
-- The existing unique constraint still gives each service tag one warranty,
-- and workstation queries continue to match optional warranty data by tag.
ALTER TABLE public.warranty
    DROP CONSTRAINT fk_warranty_workstation,
    ADD CONSTRAINT chk_warranty_service_tag_not_blank CHECK (btrim(service_tag) <> '');

COMMIT;
