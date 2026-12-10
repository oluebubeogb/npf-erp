-- 2-step login: replay protection (last accepted 30 s step) and admin reset tracking. Additive only.
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS totp_last_step bigint;
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS totp_reset_at timestamptz;   -- set by an admin reset; cleared when the user finishes new setup
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS totp_reset_by uuid;
