-- Additive controls for independent section records. Existing rows remain ordinary and active.
ALTER TABLE finance_inbound_records
  ADD COLUMN IF NOT EXISTS workflow_status VARCHAR(32) NOT NULL DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS is_confidential BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_by_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS updated_by_name VARCHAR(255) NULL;

ALTER TABLE prosecution_administration_inbound_records
  ADD COLUMN IF NOT EXISTS workflow_status VARCHAR(32) NOT NULL DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS is_confidential BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_by_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS updated_by_name VARCHAR(255) NULL;
