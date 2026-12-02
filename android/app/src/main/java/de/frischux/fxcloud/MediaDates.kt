package de.frischux.fxcloud

import android.media.ExifInterface
import java.io.ByteArrayInputStream

/**
 * The capture date of a photo, read from its plaintext bytes - the caller
 * has them either before encrypting (an upload) or just after decrypting
 * (a thumbnail): EXIF `DateTimeOriginal`, falling back to `DateTime`, as
 * the naive wall time the timeline groups by ("2026-06-14T18:23:05",
 * camera-local - its date part is the day the group means). Best-effort:
 * a file without a readable date returns null and stays on its
 * modification date.
 */
fun captureDateOf(bytes: ByteArray): String? {
    return try {
        val exif = ExifInterface(ByteArrayInputStream(bytes))
        val raw = exif.getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL)
            ?: exif.getAttribute(ExifInterface.TAG_DATETIME)
            ?: return null
        val m = CAPTURE_RE.find(raw.trim()) ?: return null
        val (y, mo, d, h, mi, s) = m.destructured
        "$y-$mo-${d}T$h:$mi:$s"
    } catch (_: Throwable) {
        null
    }
}

private val CAPTURE_RE =
    Regex("""^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})""")
