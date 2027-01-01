package de.frischux.fxcloud

import android.app.Application
import android.content.ContentValues
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter

/**
 * Diagnostic shell for the R8 startup crash (v0.5.8): installs an
 * uncaught-exception recorder in attachBaseContext - which runs before
 * the startup ContentProviders and before any Activity - so a crash
 * anywhere on any thread writes its stacktrace to Downloads instead of
 * dying silently. Readable in the Files app, no adb needed.
 *
 * Two files, so the absence of one is information too:
 *  - "fxcloud-boot.txt"    written first: proves our code ran at all
 *  - "fxcloud-crash.txt"   written by the handler: the trace itself
 */
class FxCloudApp : Application() {
    override fun attachBaseContext(base: android.content.Context) {
        super.attachBaseContext(base)
        // Marker: if this file exists but no crash file, the handler
        // never fired (native crash or death before our code).
        try {
            File(base.getExternalFilesDir(null), "fxcloud-boot.txt")
                .writeText("attachBaseContext reached ${System.currentTimeMillis()}")
        } catch (_: Throwable) {
        }
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            try {
                val sw = StringWriter()
                throwable.printStackTrace(PrintWriter(sw))
                val trace = buildString {
                    appendLine("fxcloud crash trace")
                    appendLine("thread: ${thread.name}")
                    appendLine("time: ${System.currentTimeMillis()}")
                    appendLine()
                    appendLine(sw.toString())
                }
                // Downloads, readable in the Files app without any permission.
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        val values = ContentValues().apply {
                            put(MediaStore.MediaColumns.DISPLAY_NAME, "fxcloud-crash.txt")
                            put(MediaStore.MediaColumns.MIME_TYPE, "text/plain")
                            put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                        }
                        val uri = base.contentResolver.insert(
                            MediaStore.Downloads.EXTERNAL_CONTENT_URI, values
                        )
                        uri?.let {
                            base.contentResolver.openOutputStream(it)?.use { os ->
                                os.write(trace.toByteArray())
                            }
                        }
                    } else {
                        File(
                            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                            "fxcloud-crash.txt"
                        ).writeText(trace)
                    }
                } catch (_: Throwable) {
                }
                // Backup in the app dir (always works, harder to read).
                try {
                    File(base.getExternalFilesDir(null), "fxcloud-crash.txt")
                        .writeText(trace)
                } catch (_: Throwable) {
                }
            } catch (_: Throwable) {
                // The recorder must never mask the original crash.
            }
            previous?.uncaughtException(thread, throwable)
        }
    }
}
