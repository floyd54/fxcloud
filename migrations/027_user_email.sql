-- The account's recovery mailbox (field report: "Passwort vergessen"
-- needs somewhere to write to - and an address is only as good as its
-- proof).
--
--   email            - the address, as typed. NULL = the account has no
--                      recovery mail (the login page asks once).
--   email_verified_at - when the mailbox was proven by clicking the
--                      verification link. Until then the address is
--                      decoration: no password-reset mail ever goes to
--                      an unproven address (a typo would otherwise send
--                      the keys to the kingdom to a stranger).
ALTER TABLE users ADD COLUMN email TEXT;
ALTER TABLE users ADD COLUMN email_verified_at TEXT;
