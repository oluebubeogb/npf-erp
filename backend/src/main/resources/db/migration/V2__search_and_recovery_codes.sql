-- v0.0.2: typo-tolerant global search (pg_trgm) and one-time 2FA recovery codes.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS org_node_name_trgm   ON org_node  USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS station_name_trgm    ON station   USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS station_addr_trgm    ON station   USING GIN (address gin_trgm_ops);
CREATE INDEX IF NOT EXISTS personnel_name_trgm  ON personnel USING GIN (full_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS app_user_name_trgm   ON app_user  USING GIN (full_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS incident_cat_trgm    ON incident  USING GIN (category gin_trgm_ops);
CREATE INDEX IF NOT EXISTS incident_addr_trgm   ON incident  USING GIN (address gin_trgm_ops);
CREATE INDEX IF NOT EXISTS audit_event_action_trgm ON audit_event USING GIN (action gin_trgm_ops);

-- Argon2id hashes of single-use recovery codes. A code is spent by setting used_at; rows are never shown again.
CREATE TABLE recovery_code (
  id         uuid PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES app_user(id),
  code_hash  varchar(200) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_at    timestamptz
);
CREATE INDEX recovery_code_user_idx ON recovery_code(user_id) WHERE used_at IS NULL;

-- Best match of a value against several search terms (the typed text plus synonyms): trigram similarity,
-- word similarity (typos inside longer names) or a plain substring hit. Terms arrive lower-cased.
CREATE OR REPLACE FUNCTION npf_match(val text, terms text[]) RETURNS real LANGUAGE sql STABLE AS $$
  SELECT COALESCE(max(greatest(
    similarity(lower(val), t),
    word_similarity(t, lower(val)),
    CASE WHEN lower(val) LIKE '%' || t || '%' THEN 1.0 ELSE 0 END)), 0)::real
  FROM unnest(terms) AS t
  WHERE val IS NOT NULL AND t <> ''
$$;
