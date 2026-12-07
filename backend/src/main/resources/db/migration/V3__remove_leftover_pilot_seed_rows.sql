-- v0.0.3: remove rows left behind by the earlier pilot seed (v0.0.1/v1.0) in databases that were upgraded in place.
-- Markers: account emails on the reserved ".example" domain (e.g. @demo.npf.example), force numbers DEMO-%,
-- posting refs DEMO-%, and station/command names tagged "(sample)" or with address "Sample address...".
-- The append-only audit_event and incident_event tables are never touched.
-- Safe on a clean database: every statement matches nothing and changes nothing. Idempotent: a second run is a no-op.

-- 1) Accounts on the .example domain -------------------------------------------------------------
CREATE TEMP TABLE npf_old_users AS
  SELECT id FROM app_user WHERE lower(email) ~ '@([a-z0-9-]+\.)*example$';

-- Officer records of those accounts, or marked by a DEMO- force number / posting ref.
CREATE TEMP TABLE npf_old_personnel AS
  SELECT id FROM personnel
  WHERE upper(force_number) LIKE 'DEMO-%'
     OR upper(coalesce(posting_ref, '')) LIKE 'DEMO-%'
     OR user_id IN (SELECT id FROM npf_old_users);

-- Sessions, recovery codes, notifications and zone-entry sessions only reference these accounts: remove them.
DELETE FROM device_session      WHERE user_id IN (SELECT id FROM npf_old_users);
DELETE FROM recovery_code       WHERE user_id IN (SELECT id FROM npf_old_users);
DELETE FROM notification        WHERE user_id IN (SELECT id FROM npf_old_users);
DELETE FROM zone_access_session WHERE user_id IN (SELECT id FROM npf_old_users);
UPDATE personnel SET user_id = NULL WHERE user_id IN (SELECT id FROM npf_old_users);

-- Accounts that created shifts, assignments, incidents or escalation rules cannot be deleted without losing
-- operational history: disable and rename them, and move the email off the .example domain.
UPDATE app_user u SET
    active = false, full_name = 'Former pilot user',
    email = 'former-pilot-' || left(replace(u.id::text, '-', ''), 12) || '@invalid.local',
    totp_enabled = false, totp_secret_enc = NULL, updated_at = now()
WHERE u.id IN (SELECT id FROM npf_old_users)
  AND (EXISTS (SELECT 1 FROM shift s WHERE s.created_by_id = u.id)
    OR EXISTS (SELECT 1 FROM assignment a WHERE a.assigned_by_id = u.id)
    OR EXISTS (SELECT 1 FROM incident i WHERE u.id IN (i.created_by_id, i.routed_by_id, i.acknowledged_by_id, i.closed_by_id))
    OR EXISTS (SELECT 1 FROM escalation_rule r WHERE r.updated_by_id = u.id)
    OR EXISTS (SELECT 1 FROM station s WHERE s.verified_by_id = u.id));

DELETE FROM app_user WHERE id IN (SELECT id FROM npf_old_users) AND email NOT LIKE 'former-pilot-%@invalid.local';

-- 2) Officer records -----------------------------------------------------------------------------
-- Roster entries of these officers are operational schedule data (not append-only): remove them.
DELETE FROM shift WHERE personnel_id IN (SELECT id FROM npf_old_personnel);

-- Officers assigned to incidents stay (assignment history), but are retired and renamed.
UPDATE personnel p SET
    status = 'INACTIVE', full_name = 'Former pilot officer',
    force_number = 'FORMER-' || left(replace(p.id::text, '-', ''), 12),
    posting_ref = NULL, next_of_kin_enc = NULL, user_id = NULL, updated_at = now()
WHERE p.id IN (SELECT id FROM npf_old_personnel)
  AND EXISTS (SELECT 1 FROM assignment a WHERE a.personnel_id = p.id);

DELETE FROM personnel p
WHERE p.id IN (SELECT id FROM npf_old_personnel)
  AND p.force_number NOT LIKE 'FORMER-%';

-- 3) "(sample)" labels on commands and stations ---------------------------------------------------
UPDATE org_node SET name = trim(regexp_replace(name, '\s*\(sample\)', '', 'gi')), updated_at = now()
WHERE name ~* '\(sample\)';
UPDATE station SET name = trim(regexp_replace(name, '\s*\(sample\)', '', 'gi')), updated_at = now()
WHERE name ~* '\(sample\)';
UPDATE station SET address = NULL, updated_at = now()
WHERE address ~* '^sample address';

DROP TABLE IF EXISTS npf_old_personnel;
DROP TABLE IF EXISTS npf_old_users;
