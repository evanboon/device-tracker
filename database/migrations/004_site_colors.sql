ALTER TABLE public.member_centre
    ADD COLUMN color varchar(7),
    ADD CONSTRAINT chk_member_centre_color
        CHECK (color ~ '^#[0-9A-Fa-f]{6}$');
