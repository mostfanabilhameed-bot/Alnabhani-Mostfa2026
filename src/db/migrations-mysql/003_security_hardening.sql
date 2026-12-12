-- MySQL security hardening and attachment uniqueness
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS csrf_token VARCHAR(128);

DELETE a FROM attachments a
JOIN (SELECT transaction_id, MAX(id) AS keep_id FROM attachments GROUP BY transaction_id) k
  ON k.transaction_id = a.transaction_id
WHERE a.id <> k.keep_id;

CREATE UNIQUE INDEX idx_unique_transaction_attachment ON attachments(transaction_id);
