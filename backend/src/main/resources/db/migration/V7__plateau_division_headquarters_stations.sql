-- Keep source provenance for the limited set of Plateau division HQ pins added by SeedRunner.
-- SeedRunner runs after Flyway and after the Plateau hierarchy exists.
ALTER TABLE station ADD COLUMN source_record_id varchar(30) UNIQUE REFERENCES plateau_facility_review(source_record_id);
CREATE INDEX station_source_record_idx ON station(source_record_id);
