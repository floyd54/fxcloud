-- Single-use, expiring tokens mailed to a user: email verification now,
-- password reset later - one mechanism for both, the same discipline
-- the public links use (only the SHA-256 of the token is ever stored).
--
--   kind      - 'verify_email' | 'reset_password' (a token of one kind
--               can never act as the other)
--   token_hash - sha256 of the token in the mail link
--   expires_at - 24h for verification, shorter for resets
--   used_at   - set on redemption: a token works exactly once
CREATE TABLE IF NOT EXISTS user_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_user_tokens_hash ON user_tokens(token_hash);
