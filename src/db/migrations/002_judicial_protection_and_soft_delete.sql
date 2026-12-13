-- 002_judicial_protection_and_soft_delete.sql
-- Enhanced judicial record preservation: ON DELETE RESTRICT and Soft Deletion

-- 1. Add soft delete tracking columns to inbound_transactions
ALTER TABLE inbound_transactions 
ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE inbound_transactions 
ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE DEFAULT NULL;

ALTER TABLE inbound_transactions 
ADD COLUMN IF NOT EXISTS deleted_by VARCHAR(64) DEFAULT NULL;

ALTER TABLE inbound_transactions 
ADD COLUMN IF NOT EXISTS delete_reason TEXT DEFAULT NULL;

-- 2. Convert Foreign Key constraints from CASCADE to RESTRICT to enforce strict judicial custody
DO $$
BEGIN
  -- 1. judicial_directives
  IF EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'judicial_directives_transaction_id_fkey') THEN
    ALTER TABLE judicial_directives DROP CONSTRAINT judicial_directives_transaction_id_fkey;
  END IF;
  ALTER TABLE judicial_directives ADD CONSTRAINT judicial_directives_transaction_id_fkey
    FOREIGN KEY (transaction_id) REFERENCES inbound_transactions(id) ON DELETE RESTRICT;

  -- 2. modification_requests
  IF EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'modification_requests_transaction_id_fkey') THEN
    ALTER TABLE modification_requests DROP CONSTRAINT modification_requests_transaction_id_fkey;
  END IF;
  ALTER TABLE modification_requests ADD CONSTRAINT modification_requests_transaction_id_fkey
    FOREIGN KEY (transaction_id) REFERENCES inbound_transactions(id) ON DELETE RESTRICT;

  -- 3. discharged_drafts
  IF EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'discharged_drafts_transaction_id_fkey') THEN
    ALTER TABLE discharged_drafts DROP CONSTRAINT discharged_drafts_transaction_id_fkey;
  END IF;
  ALTER TABLE discharged_drafts ADD CONSTRAINT discharged_drafts_transaction_id_fkey
    FOREIGN KEY (transaction_id) REFERENCES inbound_transactions(id) ON DELETE RESTRICT;

  -- 4. attachments
  IF EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'attachments_transaction_id_fkey') THEN
    ALTER TABLE attachments DROP CONSTRAINT attachments_transaction_id_fkey;
  END IF;
  ALTER TABLE attachments ADD CONSTRAINT attachments_transaction_id_fkey
    FOREIGN KEY (transaction_id) REFERENCES inbound_transactions(id) ON DELETE RESTRICT;

  -- 5. timelines
  IF EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'timelines_transaction_id_fkey') THEN
    ALTER TABLE timelines DROP CONSTRAINT timelines_transaction_id_fkey;
  END IF;
  ALTER TABLE timelines ADD CONSTRAINT timelines_transaction_id_fkey
    FOREIGN KEY (transaction_id) REFERENCES inbound_transactions(id) ON DELETE RESTRICT;
END $$;

-- 3. Indexes for soft delete queries
CREATE INDEX IF NOT EXISTS idx_inbound_is_deleted ON inbound_transactions(is_deleted);
