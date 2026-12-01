-- Blob integrity (Audit.md F12's real lesson: media dies quietly, the
-- database loudly - so the bytes get watched too).
--
--   content_hash    - SHA-256 (hex) of the stored blob bytes, exactly as
--                     written (for encrypted rows that is the FXE1
--                     container). Set at write time; rows older than this
--                     migration get theirs from the scrub's backfill.
--   hash_checked_at - when the scrub last compared blob against hash.
--     NULL = never, and the scrub orders by it, so every row is walked.
--   hash_bad        - 1 = the last comparison found the blob damaged.
--     Cleared by a later good comparison or a rewrite of the content.
ALTER TABLE files ADD COLUMN content_hash TEXT;
ALTER TABLE files ADD COLUMN hash_checked_at TEXT;
ALTER TABLE files ADD COLUMN hash_bad INTEGER NOT NULL DEFAULT 0;
