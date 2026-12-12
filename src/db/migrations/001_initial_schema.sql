-- 001_initial_schema.sql: Initial PostgreSQL Schema for Electronic Preliminary Inbound System

-- 1. Users & RBAC
CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) PRIMARY KEY,
  national_id VARCHAR(64),
  name VARCHAR(255) NOT NULL,
  role VARCHAR(64) NOT NULL CHECK (role IN ('admin', 'dept_head', 'attorney_general', 'clerk')),
  title VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  department VARCHAR(255) NOT NULL,
  badge_number VARCHAR(64) UNIQUE NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  custom_permissions JSONB NOT NULL DEFAULT '{}',
  last_login TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Sessions (Real Server-Authoritative Authentication)
CREATE TABLE IF NOT EXISTS sessions (
  token VARCHAR(128) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL
);

-- 3. Inbound Annual Sequences (Atomic sequence generation in DB transaction)
CREATE TABLE IF NOT EXISTS sequences (
  year INT NOT NULL,
  prefix VARCHAR(16) NOT NULL DEFAULT 'و',
  last_number INT NOT NULL DEFAULT 0,
  PRIMARY KEY (year, prefix)
);

-- 4. Inbound Transactions
CREATE TABLE IF NOT EXISTS inbound_transactions (
  id VARCHAR(64) PRIMARY KEY,
  inbound_number VARCHAR(64) UNIQUE NOT NULL,
  sequence_number INT NOT NULL,
  inbound_year INT NOT NULL,
  external_letter_number VARCHAR(128) NOT NULL,
  external_letter_date VARCHAR(64) NOT NULL,
  inbound_date VARCHAR(64) NOT NULL,
  sender_entity VARCHAR(255) NOT NULL,
  sender_department VARCHAR(255),
  subject TEXT NOT NULL,
  category VARCHAR(255) NOT NULL,
  urgency VARCHAR(32) NOT NULL CHECK (urgency IN ('routine', 'urgent', 'top_urgent', 'immediate')),
  confidentiality VARCHAR(32) NOT NULL CHECK (confidentiality IN ('normal', 'confidential', 'top_secret', 'restricted')),
  status VARCHAR(32) NOT NULL CHECK (status IN ('new', 'under_review', 'referred_to_ag', 'approved', 'rejected', 'dispatched', 'archived')),
  delivery_method VARCHAR(32) NOT NULL,
  received_by VARCHAR(255) NOT NULL,
  receiver_dept VARCHAR(255) NOT NULL,
  notes TEXT DEFAULT '',
  is_locked BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  CONSTRAINT uq_year_sequence UNIQUE (inbound_year, sequence_number)
);

-- 5. Judicial Directives
CREATE TABLE IF NOT EXISTS judicial_directives (
  id VARCHAR(64) PRIMARY KEY,
  transaction_id VARCHAR(64) UNIQUE NOT NULL REFERENCES inbound_transactions(id) ON DELETE CASCADE,
  directive_text TEXT NOT NULL,
  directed_at VARCHAR(64) NOT NULL,
  directed_by VARCHAR(255) NOT NULL,
  directed_by_user_id VARCHAR(64) REFERENCES users(id),
  action_required VARCHAR(255) NOT NULL,
  decision_type VARCHAR(32) DEFAULT 'approved',
  is_locked BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. Modification Requests
CREATE TABLE IF NOT EXISTS modification_requests (
  id VARCHAR(64) PRIMARY KEY,
  transaction_id VARCHAR(64) NOT NULL REFERENCES inbound_transactions(id) ON DELETE CASCADE,
  requested_by VARCHAR(255) NOT NULL,
  requested_by_user_id VARCHAR(64) REFERENCES users(id),
  requested_at VARCHAR(64) NOT NULL,
  reason TEXT NOT NULL,
  proposed_subject TEXT,
  proposed_category VARCHAR(255),
  proposed_urgency VARCHAR(32),
  status VARCHAR(32) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by VARCHAR(255),
  review_notes TEXT,
  reviewed_at VARCHAR(64),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 7. Discharged Drafts
CREATE TABLE IF NOT EXISTS discharged_drafts (
  id VARCHAR(64) PRIMARY KEY,
  transaction_id VARCHAR(64) UNIQUE NOT NULL REFERENCES inbound_transactions(id) ON DELETE CASCADE,
  draft_text TEXT NOT NULL,
  drafted_by VARCHAR(255) NOT NULL,
  drafted_at VARCHAR(64) NOT NULL,
  is_finalized BOOLEAN DEFAULT FALSE,
  notes TEXT DEFAULT '',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 8. Transaction Attachments
CREATE TABLE IF NOT EXISTS attachments (
  id VARCHAR(64) PRIMARY KEY,
  transaction_id VARCHAR(64) NOT NULL REFERENCES inbound_transactions(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  size VARCHAR(64) NOT NULL,
  type VARCHAR(64) NOT NULL,
  storage_path TEXT NOT NULL,
  sha256 VARCHAR(64) NOT NULL,
  uploaded_by VARCHAR(255) NOT NULL,
  uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 9. Transaction Timelines
CREATE TABLE IF NOT EXISTS timelines (
  id VARCHAR(64) PRIMARY KEY,
  transaction_id VARCHAR(64) NOT NULL REFERENCES inbound_transactions(id) ON DELETE CASCADE,
  timestamp VARCHAR(64) NOT NULL,
  action VARCHAR(255) NOT NULL,
  actor VARCHAR(255) NOT NULL,
  notes TEXT DEFAULT '',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 10. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id VARCHAR(64) PRIMARY KEY,
  timestamp VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  user_name VARCHAR(255) NOT NULL,
  user_role VARCHAR(64) NOT NULL,
  action VARCHAR(255) NOT NULL,
  target VARCHAR(255) NOT NULL,
  status VARCHAR(32) NOT NULL CHECK (status IN ('allowed', 'denied')),
  details TEXT NOT NULL,
  ip_address VARCHAR(64) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 11. System Settings & Reference Data
CREATE TABLE IF NOT EXISTS system_settings (
  key VARCHAR(64) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 12. Migrations tracking table
CREATE TABLE IF NOT EXISTS migrations (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) UNIQUE NOT NULL,
  executed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for performance & rapid search
CREATE INDEX IF NOT EXISTS idx_inbound_year_seq ON inbound_transactions(inbound_year, sequence_number);
CREATE INDEX IF NOT EXISTS idx_inbound_status ON inbound_transactions(status);
CREATE INDEX IF NOT EXISTS idx_inbound_confidentiality ON inbound_transactions(confidentiality);
CREATE INDEX IF NOT EXISTS idx_inbound_urgency ON inbound_transactions(urgency);
CREATE INDEX IF NOT EXISTS idx_inbound_date ON inbound_transactions(inbound_date);
CREATE INDEX IF NOT EXISTS idx_audit_user_id ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at);
