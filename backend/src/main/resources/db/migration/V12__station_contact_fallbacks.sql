-- Command-level emergency contacts are displayed as fallbacks, never as station direct lines.
CREATE TABLE org_node_public_contact (
  id bigserial PRIMARY KEY,
  org_node_id uuid NOT NULL REFERENCES org_node(id) ON DELETE CASCADE,
  label varchar(100) NOT NULL,
  phone varchar(40) NOT NULL,
  source_url text NOT NULL,
  UNIQUE (org_node_id, label, phone)
);
CREATE INDEX org_node_public_contact_node_idx ON org_node_public_contact(org_node_id);

INSERT INTO org_node_public_contact (org_node_id, label, phone, source_url)
SELECT id, 'Plateau Police Control Room', '07059473022', 'https://punchng.com/lent-ramadan-police-begin-24-hour-patrol-in-plateau/' FROM org_node WHERE code = 'PLT'
UNION ALL
SELECT id, 'Plateau Police Control Room', '08038907662', 'https://punchng.com/lent-ramadan-police-begin-24-hour-patrol-in-plateau/' FROM org_node WHERE code = 'PLT'
UNION ALL
SELECT id, 'FCT Police Control Room', '08061581938', 'https://fcta.gov.ng/faq/' FROM org_node WHERE code = 'FCT'
UNION ALL
SELECT id, 'Lagos Emergency Control Centre', '112', 'https://radionigerialagos.gov.ng/lsccc-records-over-15m-offered-calls-11127-emergency-incidents-in-2025/' FROM org_node WHERE code = 'LAG'
UNION ALL
SELECT id, 'Lagos Emergency Control Centre', '767', 'https://radionigerialagos.gov.ng/lsccc-records-over-15m-offered-calls-11127-emergency-incidents-in-2025/' FROM org_node WHERE code = 'LAG';

-- These numbers were synthetic pilot examples, not station contacts.
UPDATE station SET duty_phone = NULL, updated_at = now()
WHERE official_code IN ('LAG-IKEJA-DIV','LAG-ALAUSA-DIV','LAG-OREGUN-DIV','LAG-LIONBLD-DIV','LAG-EBUTEERO-DIV');
