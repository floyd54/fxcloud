-- Whether the capture date of this row has been probed (1) or not (0).
-- The listing probes each media row exactly once and records the answer
-- in taken_at - "probed, nothing found" is a fact worth remembering too,
-- or every listing would re-read every screenshot's EXIF.
ALTER TABLE files ADD COLUMN date_checked INTEGER NOT NULL DEFAULT 0;
