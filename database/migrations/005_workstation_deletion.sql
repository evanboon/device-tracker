BEGIN;

ALTER TABLE public.workstation_history
    DROP CONSTRAINT fk_history_workstation,
    ADD CONSTRAINT fk_history_workstation FOREIGN KEY (service_tag)
        REFERENCES public.workstation (service_tag) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE public.replacement_exception
    DROP CONSTRAINT fk_exception_workstation,
    ADD CONSTRAINT fk_exception_workstation FOREIGN KEY (service_tag)
        REFERENCES public.workstation (service_tag) ON UPDATE CASCADE ON DELETE CASCADE;

COMMIT;
