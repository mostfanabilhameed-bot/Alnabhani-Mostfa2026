-- 003_security_hardening.sql: CSRF token support and database-level unique attachment constraint

-- 1. Add csrf_token to sessions table if not exists
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS csrf_token VARCHAR(128);

-- 2. Ensure atomic single-attachment enforcement: Remove duplicate attachments per transaction, keeping the latest one
DELETE FROM attachments
WHERE id NOT IN (
    SELECT MAX(id)
    FROM attachments
    GROUP BY transaction_id
);

-- 3. Create unique index on attachments transaction_id to guarantee at database level that each transaction has at most 1 attachment
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_transaction_attachment ON attachments(transaction_id);
