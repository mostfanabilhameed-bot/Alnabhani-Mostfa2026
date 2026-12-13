-- 010_username_auth.sql: Migrate primary user authentication from email to username + optional email

ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(191);
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (LOWER(TRIM(username)));
