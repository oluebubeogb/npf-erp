-- NPF Station Emergency Response Platform - initial schema (v1.0)
-- Migrations are ADDITIVE ONLY: never edit an applied migration, add V2__..., V3__...
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE org_node (
  id          uuid PRIMARY KEY,
  type        varchar(30) NOT NULL CHECK (type IN ('FORCE_HQ','ZONE','STATE_COMMAND','FCT_COMMAND','AREA_COMMAND','DIVISION','POST','UNIT','SPECIAL_FORMATION')),
  name        varchar(160) NOT NULL,
  code        varchar(60) NOT NULL UNIQUE,
  parent_id   uuid REFERENCES org_node(id),
  path        varchar(2000) NOT NULL UNIQUE,   -- materialised path of ids "/<id>/<id>/"
  depth       int NOT NULL,
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX org_node_parent_idx ON org_node(parent_id);
CREATE INDEX org_node_path_idx ON org_node(path varchar_pattern_ops);

CREATE TABLE station (
  id             uuid PRIMARY KEY,
  org_node_id    uuid NOT NULL UNIQUE REFERENCES org_node(id),
  official_code  varchar(60) NOT NULL UNIQUE,
  name           varchar(160) NOT NULL,
  lat            double precision NOT NULL,
  lng            double precision NOT NULL,
  location       geography(Point,4326) GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography) STORED,
  aor            geometry(MultiPolygon,4326),
  address        varchar(300),
  duty_phone     varchar(40),
  verified       boolean NOT NULL DEFAULT false,
  verified_at    timestamptz,
  verified_by_id uuid,
  active         boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX station_location_gist ON station USING GIST (location);
CREATE INDEX station_aor_gist ON station USING GIST (aor);

CREATE TABLE app_user (
  id              uuid PRIMARY KEY,
  email           varchar(200) NOT NULL UNIQUE,
  password_hash   varchar(300) NOT NULL,
  full_name       varchar(160) NOT NULL,
  role            varchar(30) NOT NULL CHECK (role IN ('SUPER_ADMIN','ZONE_ADMIN','COMMAND_ADMIN','AREA_ADMIN','DPO','UNIT_HEAD','DISPATCHER','OFFICER','AUDITOR')),
  scope_node_id   uuid NOT NULL REFERENCES org_node(id),
  totp_secret_enc varchar(400),
  totp_enabled    boolean NOT NULL DEFAULT false,
  failed_logins   int NOT NULL DEFAULT 0,
  locked_until    timestamptz,
  active          boolean NOT NULL DEFAULT true,
  last_login_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- One active session per user (one-device rule). Refresh tokens rotate; reuse revokes the session.
CREATE TABLE device_session (
  id             uuid PRIMARY KEY,
  user_id        uuid NOT NULL REFERENCES app_user(id),
  device_id      varchar(128) NOT NULL,
  device_label   varchar(120),
  user_agent     varchar(300),
  ip             varchar(64),
  refresh_hash   varchar(128) NOT NULL,
  refresh_seq    int NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  last_seen_at   timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL,
  revoked_at     timestamptz,
  revoked_reason varchar(60)
);
CREATE INDEX device_session_user_idx ON device_session(user_id, revoked_at);

CREATE TABLE personnel (
  id                uuid PRIMARY KEY,
  force_number      varchar(30) NOT NULL UNIQUE,
  full_name         varchar(160) NOT NULL,
  rank              varchar(60) NOT NULL,
  org_node_id       uuid NOT NULL REFERENCES org_node(id),
  user_id           uuid UNIQUE REFERENCES app_user(id),
  posting_ref       varchar(80),
  operational_phone varchar(30),
  next_of_kin_enc   text,      -- AES-256-GCM: [{name, relationship, phone}]
  last_location_enc text,      -- AES-256-GCM: {lat, lng, accuracy}
  last_location_at  timestamptz,
  status            varchar(20) NOT NULL DEFAULT 'ACTIVE',
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX personnel_node_idx ON personnel(org_node_id);

CREATE TABLE shift (
  id            uuid PRIMARY KEY,
  org_node_id   uuid NOT NULL REFERENCES org_node(id),
  personnel_id  uuid NOT NULL REFERENCES personnel(id),
  role          varchar(20) NOT NULL CHECK (role IN ('DUTY_DESK','RESPONDER','SUPERVISOR')),
  starts_at     timestamptz NOT NULL,
  ends_at       timestamptz NOT NULL,
  created_by_id uuid NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at >= starts_at)
);
CREATE INDEX shift_node_time_idx ON shift(org_node_id, starts_at, ends_at);
CREATE INDEX shift_personnel_idx ON shift(personnel_id);

CREATE TABLE incident (
  id                   uuid PRIMARY KEY,
  ref                  varchar(30) NOT NULL UNIQUE,
  source               varchar(20) NOT NULL CHECK (source IN ('DISPATCHER','OFFICER','PARTNER_API')),
  category             varchar(80) NOT NULL,
  priority             varchar(2) NOT NULL CHECK (priority IN ('P1','P2','P3','P4')),
  description          varchar(2000) NOT NULL,
  lat                  double precision,
  lng                  double precision,
  location_estimated   boolean NOT NULL DEFAULT false,
  address              varchar(300),
  status               varchar(30) NOT NULL CHECK (status IN ('RECEIVED','UNDER_TRIAGE','ROUTED','AWAITING_ACK','ACKNOWLEDGED','ASSIGNED','EN_ROUTE','ON_SCENE','RESOLVED','CLOSED','DUPLICATE','CANCELLED','FALSE_REPORT','UNABLE_TO_RESPOND')),
  scope_path           varchar(2000) NOT NULL,  -- creator's command until routed, then owner station path
  suggested_station_id uuid REFERENCES station(id),
  suggested_reason     varchar(500),
  owner_station_id     uuid REFERENCES station(id),
  routed_at            timestamptz,
  routed_by_id         uuid,
  override_reason      varchar(500),
  acknowledged_at      timestamptz,
  acknowledged_by_id   uuid,
  escalation_level     int NOT NULL DEFAULT 0,
  outcome_code         varchar(60),
  closed_at            timestamptz,
  closed_by_id         uuid,
  created_by_id        uuid NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX incident_scope_idx ON incident(scope_path varchar_pattern_ops);
CREATE INDEX incident_status_idx ON incident(status);
CREATE INDEX incident_awaiting_idx ON incident(status, routed_at) WHERE status = 'AWAITING_ACK';

CREATE TABLE assignment (
  id             uuid PRIMARY KEY,
  incident_id    uuid NOT NULL REFERENCES incident(id),
  personnel_id   uuid NOT NULL REFERENCES personnel(id),
  status         varchar(20) NOT NULL CHECK (status IN ('PENDING','ACCEPTED','DECLINED','RELEASED')),
  assigned_by_id uuid NOT NULL,
  assigned_at    timestamptz NOT NULL DEFAULT now(),
  responded_at   timestamptz,
  UNIQUE (incident_id, personnel_id)
);

-- Append-only incident timeline
CREATE TABLE incident_event (
  id          bigserial PRIMARY KEY,
  incident_id uuid NOT NULL REFERENCES incident(id),
  type        varchar(60) NOT NULL,
  actor_id    uuid,
  data        jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX incident_event_incident_idx ON incident_event(incident_id);

CREATE TABLE escalation_rule (
  id            uuid PRIMARY KEY,
  priority      varchar(2) NOT NULL CHECK (priority IN ('P1','P2','P3','P4')),
  level         int NOT NULL,
  after_seconds int NOT NULL CHECK (after_seconds >= 10),
  target        varchar(20) NOT NULL CHECK (target IN ('STATION','AREA_COMMAND','STATE_COMMAND','ZONE','FORCE_HQ')),
  active        boolean NOT NULL DEFAULT true,
  version       int NOT NULL DEFAULT 1,
  updated_by_id uuid,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (priority, level)
);

-- Append-only, hash-chained audit trail
CREATE TABLE audit_event (
  id          bigserial PRIMARY KEY,
  at          timestamptz NOT NULL,
  actor_id    uuid,
  actor_role  varchar(30),
  action      varchar(80) NOT NULL,
  target_type varchar(40),
  target_id   varchar(80),
  scope_path  varchar(2000),
  reason      varchar(500),
  ip          varchar(64),
  device_id   varchar(128),
  flagged     boolean NOT NULL DEFAULT false,
  data        jsonb,
  prev_hash   varchar(64),
  hash        varchar(64) NOT NULL
);
CREATE INDEX audit_event_at_idx ON audit_event(at);
CREATE INDEX audit_event_actor_idx ON audit_event(actor_id);
CREATE INDEX audit_event_action_idx ON audit_event(action);

CREATE TABLE platform_setting (
  key           varchar(60) PRIMARY KEY,
  value         jsonb NOT NULL,
  updated_by_id uuid,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE zone_access_session (
  id              uuid PRIMARY KEY,
  user_id         uuid NOT NULL REFERENCES app_user(id),
  zone_node_id    uuid NOT NULL REFERENCES org_node(id),
  zone_path       varchar(2000) NOT NULL,
  reason          varchar(500),
  emergency       boolean NOT NULL DEFAULT false,
  review_required boolean NOT NULL DEFAULT false,
  started_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  ended_at        timestamptz
);
CREATE INDEX zone_access_user_idx ON zone_access_session(user_id, ended_at);

CREATE TABLE notification (
  id         uuid PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES app_user(id),
  type       varchar(40) NOT NULL,
  title      varchar(200) NOT NULL,
  body       varchar(1000) NOT NULL,
  data       jsonb,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notification_user_idx ON notification(user_id, read_at);

-- Human-readable incident references (NPF-<year>-<n>)
CREATE SEQUENCE incident_ref_seq START 1;

-- Append-only guard: audit and incident timeline rows can never be changed or removed.
CREATE OR REPLACE FUNCTION npf_block_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only: % is not allowed', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_event_no_update BEFORE UPDATE OR DELETE ON audit_event FOR EACH ROW EXECUTE FUNCTION npf_block_mutation();
CREATE TRIGGER audit_event_no_truncate BEFORE TRUNCATE ON audit_event FOR EACH STATEMENT EXECUTE FUNCTION npf_block_mutation();
CREATE TRIGGER incident_event_no_update BEFORE UPDATE OR DELETE ON incident_event FOR EACH ROW EXECUTE FUNCTION npf_block_mutation();
CREATE TRIGGER incident_event_no_truncate BEFORE TRUNCATE ON incident_event FOR EACH STATEMENT EXECUTE FUNCTION npf_block_mutation();
