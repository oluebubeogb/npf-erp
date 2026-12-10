-- 2-step login: learned phone clock offset (in 30 s steps, + = phone ahead) and a pending candidate waiting for a confirming code. Additive only.
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS totp_offset_steps integer NOT NULL DEFAULT 0;
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS totp_pending_offset integer;
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS totp_pending_step bigint;
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS totp_pending_at timestamptz;
