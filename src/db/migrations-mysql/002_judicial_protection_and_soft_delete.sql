-- MySQL judicial record preservation and soft deletion
ALTER TABLE inbound_transactions
  ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS deleted_at DATETIME NULL,
  ADD COLUMN IF NOT EXISTS deleted_by VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS delete_reason TEXT NULL;

CREATE INDEX idx_inbound_is_deleted ON inbound_transactions(is_deleted);
