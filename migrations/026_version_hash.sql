-- The version-history blobs get the same checksum treatment as the
-- content blobs (migrations/025): what the history preserves is bytes,
-- and bytes rot the same way.
--
--   content_hash    - SHA-256 (hex) of the version blob. At pin time it
--                     is the hash the *outgoing* content carried - the
--                     version is those bytes, verbatim.
--   hash_checked_at - when the scrub last compared blob against hash
--                     (NULL = never, walked first).
--   hash_bad        - 1 = the comparison found the version blob damaged.
ALTER TABLE file_versions ADD COLUMN content_hash TEXT;
ALTER TABLE file_versions ADD COLUMN hash_checked_at TEXT;
ALTER TABLE file_versions ADD COLUMN hash_bad INTEGER NOT NULL DEFAULT 0;
