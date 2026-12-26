-- Optional passwords on public links (concepts/public_links.md section 14).
--
-- The token stays the bearer of the link; the password gates the
-- visitor session for that one link.
--
--   pass_hash   argon2 PHC of the password (the accounts' hasher),
--               NULL = no password. Never stored or echoed in clear.
--   pass_secret 32 random bytes, hex: the signing key for the
--               visitor's cookie (HMAC), so a restart needs no state
--               and the secret only ever has to be present.
ALTER TABLE public_links ADD COLUMN pass_hash TEXT;
ALTER TABLE public_links ADD COLUMN pass_secret TEXT;
