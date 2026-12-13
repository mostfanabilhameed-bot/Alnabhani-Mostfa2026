-- Independent section scopes and registration tables. Existing inbound data is untouched.
ALTER TABLE users ADD COLUMN IF NOT EXISTS section_scopes JSONB;

CREATE TABLE IF NOT EXISTS finance_inbound_records (
  id VARCHAR(64) PRIMARY KEY,
  inbound_number VARCHAR(64) UNIQUE NOT NULL,
  sequence_number INT NOT NULL,
  inbound_year INT NOT NULL,
  sender_entity VARCHAR(255) NOT NULL,
  subject VARCHAR(500) NOT NULL,
  category VARCHAR(255) NOT NULL,
  urgency VARCHAR(64) NOT NULL,
  notes TEXT,
  status VARCHAR(64) NOT NULL DEFAULT 'new',
  registered_by_id VARCHAR(64) NOT NULL,
  registered_by_name VARCHAR(255) NOT NULL,
  attachment_name VARCHAR(255) NOT NULL,
  attachment_path VARCHAR(500) NOT NULL,
  idempotency_key VARCHAR(128) UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS prosecution_administration_inbound_records (
  id VARCHAR(64) PRIMARY KEY,
  inbound_number VARCHAR(64) UNIQUE NOT NULL,
  sequence_number INT NOT NULL,
  inbound_year INT NOT NULL,
  sender_entity VARCHAR(255) NOT NULL,
  subject VARCHAR(500) NOT NULL,
  category VARCHAR(255) NOT NULL,
  urgency VARCHAR(64) NOT NULL,
  notes TEXT,
  status VARCHAR(64) NOT NULL DEFAULT 'new',
  registered_by_id VARCHAR(64) NOT NULL,
  registered_by_name VARCHAR(255) NOT NULL,
  attachment_name VARCHAR(255) NOT NULL,
  attachment_path VARCHAR(500) NOT NULL,
  idempotency_key VARCHAR(128) UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
