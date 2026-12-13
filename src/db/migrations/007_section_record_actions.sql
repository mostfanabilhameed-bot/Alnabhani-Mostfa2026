-- Independent signed-document and directive timeline for finance and prosecution administration records.
CREATE TABLE IF NOT EXISTS section_record_actions (
  id VARCHAR(64) PRIMARY KEY,
  section_code VARCHAR(64) NOT NULL,
  record_id VARCHAR(64) NOT NULL,
  action_type VARCHAR(32) NOT NULL,
  directive_text TEXT NULL,
  directed_at VARCHAR(255) NULL,
  action_required VARCHAR(255) NULL,
  signed_file_name VARCHAR(255) NULL,
  signed_file_path VARCHAR(500) NULL,
  signed_by_id VARCHAR(64) NULL,
  signed_by_name VARCHAR(255) NULL,
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_section_record_actions_record ON section_record_actions (section_code, record_id);
