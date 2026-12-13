-- 010_username_auth.sql: Migrate primary user authentication from email to username + optional email (MySQL)

ALTER TABLE users ADD COLUMN username VARCHAR(191) NULL;
ALTER TABLE users MODIFY COLUMN email VARCHAR(255) NULL;

CREATE UNIQUE INDEX idx_users_username ON users (username);
