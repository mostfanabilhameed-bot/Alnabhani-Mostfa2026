-- 009_complete_section_isolation.sql: Complete 3-section DB isolation, dedicated sequences, attachments, and history tables

-- 1. Allow all 6 official roles on users table and add explicit primary_section column
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users
  ADD CONSTRAINT users_role_check
  CHECK (role IN ('admin', 'dept_head', 'finance_general_manager', 'prosecution_general_manager', 'attorney_general', 'clerk'));

ALTER TABLE users ADD COLUMN IF NOT EXISTS primary_section VARCHAR(64);

-- 2. Tag audit_logs by section
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS section_code VARCHAR(64) DEFAULT 'PRIMARY_INBOUND';
CREATE INDEX IF NOT EXISTS idx_audit_section_code ON audit_logs (section_code);

-- 3. Dedicated independent atomic sequence tables per section
CREATE TABLE IF NOT EXISTS finance_sequences (
  year INT PRIMARY KEY,
  last_number INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS prosecution_administration_sequences (
  year INT PRIMARY KEY,
  last_number INT NOT NULL DEFAULT 0
);

-- 4. Dedicated attachment tables per section (preserving existing records)
CREATE TABLE IF NOT EXISTS finance_attachments (
  id VARCHAR(64) PRIMARY KEY,
  record_id VARCHAR(64) NOT NULL REFERENCES finance_inbound_records(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  size VARCHAR(64) NOT NULL,
  type VARCHAR(64) NOT NULL DEFAULT 'pdf',
  storage_path TEXT NOT NULL,
  sha256 VARCHAR(64) NOT NULL DEFAULT '',
  uploaded_by VARCHAR(255) NOT NULL,
  uploaded_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_finance_attachments_record ON finance_attachments (record_id);

CREATE TABLE IF NOT EXISTS prosecution_administration_attachments (
  id VARCHAR(64) PRIMARY KEY,
  record_id VARCHAR(64) NOT NULL REFERENCES prosecution_administration_inbound_records(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  size VARCHAR(64) NOT NULL,
  type VARCHAR(64) NOT NULL DEFAULT 'pdf',
  storage_path TEXT NOT NULL,
  sha256 VARCHAR(64) NOT NULL DEFAULT '',
  uploaded_by VARCHAR(255) NOT NULL,
  uploaded_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prosecution_attachments_record ON prosecution_administration_attachments (record_id);

-- 5. Dedicated movement/history tables per section
CREATE TABLE IF NOT EXISTS finance_record_history (
  id VARCHAR(64) PRIMARY KEY,
  record_id VARCHAR(64) NOT NULL REFERENCES finance_inbound_records(id) ON DELETE CASCADE,
  action_type VARCHAR(64) NOT NULL,
  actor_id VARCHAR(64),
  actor_name VARCHAR(255) NOT NULL,
  details TEXT,
  signed_file_name VARCHAR(255),
  signed_file_path VARCHAR(500),
  directive_text TEXT,
  directed_at VARCHAR(255),
  action_required VARCHAR(255),
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_finance_history_record ON finance_record_history (record_id);

CREATE TABLE IF NOT EXISTS prosecution_administration_record_history (
  id VARCHAR(64) PRIMARY KEY,
  record_id VARCHAR(64) NOT NULL REFERENCES prosecution_administration_inbound_records(id) ON DELETE CASCADE,
  action_type VARCHAR(64) NOT NULL,
  actor_id VARCHAR(64),
  actor_name VARCHAR(255) NOT NULL,
  details TEXT,
  signed_file_name VARCHAR(255),
  signed_file_path VARCHAR(500),
  directive_text TEXT,
  directed_at VARCHAR(255),
  action_required VARCHAR(255),
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prosecution_history_record ON prosecution_administration_record_history (record_id);

-- 6. Useful indexes for isolated section records
CREATE INDEX IF NOT EXISTS idx_finance_records_year_seq ON finance_inbound_records (inbound_year, sequence_number);
CREATE INDEX IF NOT EXISTS idx_finance_records_status ON finance_inbound_records (workflow_status);
CREATE INDEX IF NOT EXISTS idx_prosecution_records_year_seq ON prosecution_administration_inbound_records (inbound_year, sequence_number);
CREATE INDEX IF NOT EXISTS idx_prosecution_records_status ON prosecution_administration_inbound_records (workflow_status);

-- 7. Backfill sequence counters, attachments, and history from any pre-existing records idempotently
INSERT INTO finance_sequences (year, last_number)
SELECT inbound_year, COALESCE(MAX(sequence_number), 0)
FROM finance_inbound_records
GROUP BY inbound_year
ON CONFLICT (year) DO UPDATE SET last_number = GREATEST(finance_sequences.last_number, EXCLUDED.last_number);

INSERT INTO prosecution_administration_sequences (year, last_number)
SELECT inbound_year, COALESCE(MAX(sequence_number), 0)
FROM prosecution_administration_inbound_records
GROUP BY inbound_year
ON CONFLICT (year) DO UPDATE SET last_number = GREATEST(prosecution_administration_sequences.last_number, EXCLUDED.last_number);

INSERT INTO finance_attachments (id, record_id, name, size, type, storage_path, sha256, uploaded_by, uploaded_at)
SELECT 'fatt-' || id, id, attachment_name, 'PDF', 'pdf', attachment_path, '', registered_by_name, created_at
FROM finance_inbound_records
WHERE attachment_path IS NOT NULL AND attachment_path <> ''
ON CONFLICT (id) DO NOTHING;

INSERT INTO prosecution_administration_attachments (id, record_id, name, size, type, storage_path, sha256, uploaded_by, uploaded_at)
SELECT 'patt-' || id, id, attachment_name, 'PDF', 'pdf', attachment_path, '', registered_by_name, created_at
FROM prosecution_administration_inbound_records
WHERE attachment_path IS NOT NULL AND attachment_path <> ''
ON CONFLICT (id) DO NOTHING;

INSERT INTO finance_record_history (id, record_id, action_type, actor_id, actor_name, details, signed_file_name, signed_file_path, directive_text, directed_at, action_required, is_locked, created_at)
SELECT id, record_id, action_type, signed_by_id, COALESCE(signed_by_name, 'النظام'), directive_text, signed_file_name, signed_file_path, directive_text, directed_at, action_required, is_locked, created_at
FROM section_record_actions
WHERE section_code = 'FINANCE'
ON CONFLICT (id) DO NOTHING;

INSERT INTO prosecution_administration_record_history (id, record_id, action_type, actor_id, actor_name, details, signed_file_name, signed_file_path, directive_text, directed_at, action_required, is_locked, created_at)
SELECT id, record_id, action_type, signed_by_id, COALESCE(signed_by_name, 'النظام'), directive_text, signed_file_name, signed_file_path, directive_text, directed_at, action_required, is_locked, created_at
FROM section_record_actions
WHERE section_code = 'PROSECUTION_ADMINISTRATION'
ON CONFLICT (id) DO NOTHING;
