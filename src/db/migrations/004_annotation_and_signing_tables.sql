-- 004_annotation_and_signing_tables.sql: In-app stylus annotation drafts and signed judicial PDFs

CREATE TABLE IF NOT EXISTS annotation_drafts (
  id VARCHAR(64) PRIMARY KEY,
  transaction_id VARCHAR(64) UNIQUE NOT NULL REFERENCES inbound_transactions(id) ON DELETE CASCADE,
  version INT NOT NULL DEFAULT 1,
  strokes JSONB NOT NULL DEFAULT '[]',
  directive_text TEXT,
  directed_at VARCHAR(255),
  action_required VARCHAR(255),
  decision_type VARCHAR(32) DEFAULT 'approved',
  updated_by VARCHAR(255) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS signed_judicial_documents (
  id VARCHAR(64) PRIMARY KEY,
  transaction_id VARCHAR(64) UNIQUE NOT NULL REFERENCES inbound_transactions(id) ON DELETE RESTRICT,
  document_name VARCHAR(255) NOT NULL,
  storage_path TEXT NOT NULL,
  sha256 VARCHAR(64) NOT NULL,
  size_formatted VARCHAR(64) NOT NULL,
  signed_by VARCHAR(255) NOT NULL,
  signed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
