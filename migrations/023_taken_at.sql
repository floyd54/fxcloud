-- Capture time for the timeline: when a photo was taken (EXIF) or a
-- video filmed (its container metadata), as a naive local wall time
-- ("YYYY-MM-DDTHH:MM:SS") - zone-less on purpose, because the day the
-- camera recorded is the day the timeline groups under. NULL = unknown
-- (not media, no date in the file, or not probed yet); the entry then
-- stays on its modification date.
ALTER TABLE files ADD COLUMN taken_at TEXT;
