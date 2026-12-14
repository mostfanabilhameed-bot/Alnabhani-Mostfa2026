-- Additive workflow fields for discharge approval and final dispatch.
ALTER TABLE inbound_transactions
  ADD COLUMN IF NOT EXISTS discharge_text TEXT NULL,
  ADD COLUMN IF NOT EXISTS discharge_notes TEXT NULL,
  ADD COLUMN IF NOT EXISTS discharge_finalized BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS discharged_by VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS discharged_at VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS final_dispatch_target VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS final_dispatch_notes TEXT NULL,
  ADD COLUMN IF NOT EXISTS final_dispatched_by VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS final_dispatched_at VARCHAR(64) NULL;

ALTER TABLE finance_inbound_records
  ADD COLUMN IF NOT EXISTS discharge_text TEXT NULL,
  ADD COLUMN IF NOT EXISTS discharge_notes TEXT NULL,
  ADD COLUMN IF NOT EXISTS discharge_finalized BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS discharged_by VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS discharged_at VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS final_dispatch_target VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS final_dispatch_notes TEXT NULL,
  ADD COLUMN IF NOT EXISTS final_dispatched_by VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS final_dispatched_at VARCHAR(64) NULL;

ALTER TABLE prosecution_administration_inbound_records
  ADD COLUMN IF NOT EXISTS discharge_text TEXT NULL,
  ADD COLUMN IF NOT EXISTS discharge_notes TEXT NULL,
  ADD COLUMN IF NOT EXISTS discharge_finalized BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS discharged_by VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS discharged_at VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS final_dispatch_target VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS final_dispatch_notes TEXT NULL,
  ADD COLUMN IF NOT EXISTS final_dispatched_by VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS final_dispatched_at VARCHAR(64) NULL;
