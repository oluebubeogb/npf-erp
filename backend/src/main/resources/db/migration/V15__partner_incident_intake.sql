CREATE TABLE integration_client (
  id uuid PRIMARY KEY,
  name varchar(120) NOT NULL,
  client_code varchar(40) NOT NULL UNIQUE,
  scope_node_id uuid NOT NULL REFERENCES org_node(id),
  token_hash varchar(64) NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);

CREATE TABLE partner_incident (
  id bigserial PRIMARY KEY,
  client_id uuid NOT NULL REFERENCES integration_client(id),
  external_id varchar(120) NOT NULL,
  payload_hash varchar(64) NOT NULL,
  incident_id uuid NOT NULL UNIQUE REFERENCES incident(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, external_id)
);
CREATE INDEX partner_incident_client_idx ON partner_incident(client_id, created_at DESC);
