-- Additive controls for independent section records. Existing rows remain ordinary and active.
ALTER TABLE finance_inbound_records
  ADD COLUMN workflow_status VARCHAR(32) NOT NULL DEFAULT 'new',
  ADD COLUMN is_confidential BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN updated_at DATETIME DEFAULT NOW(),
  ADD COLUMN updated_by_id VARCHAR(64) NULL,
  ADD COLUMN updated_by_name VARCHAR(255) NULL;

ALTER TABLE prosecution_administration_inbound_records
  ADD COLUMN workflow_status VARCHAR(32) NOT NULL DEFAULT 'new',
  ADD COLUMN is_confidential BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN updated_at DATETIME DEFAULT NOW(),
  ADD COLUMN updated_by_id VARCHAR(64) NULL,
  ADD COLUMN updated_by_name VARCHAR(255) NULL;
