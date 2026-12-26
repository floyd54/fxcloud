package de.frischux.fxcloud

import android.content.ContentResolver
import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.Worker
import androidx.work.WorkerParameters
import androidx.work.WorkManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * Folder sync (concepts/android.md, "Folder sync"): one-way phone ->
 * server for a set of rules. The rules and the change manifest live in
 * app-private storage (filesDir), never on the server; the bytes travel
 * through the same upload core the manual flows use, so fresh file keys
 * under the folder's, the names_enc temp-rename dance, quota checks and
 * the server's version pinning all apply unchanged.
 *
 * No deletion propagation, no down-sync, no conflicts (the spec's
 * boundaries): a file is created or overwritten, nothing else ever
 * happens to the server.
 */

/** The root key, mirrored from the activity at every write (memory
 *  only, DECISION7): while the app holds the unlock the periodic
 *  worker can encrypt too; a cold process has null and skips the
 *  encrypted rules - the status screen says so. */
object SyncKeys {
    @Volatile
    var rk: ByteArray? = null
}

/** One configured pair: the source tree on the phone, the target
 *  folder on the server, the toggle, and the last run's verdict (the
 *  status screen is the truth, per the spec). */
data class SyncRule(
    val id: Long,
    val treeUri: String,
    val sourceLabel: String,
    val targetId: Long?,
    val targetLabel: String,
    var enabled: Boolean = true,
    /** The watermark stands unless this is on: with it, everything
     *  not yet recorded uploads on the next run - the camera-roll
     *  case, where the pre-existing files are the point. */
    var includeExisting: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
    var lastRunAt: Long? = null,
    var lastResult: String? = null,
    var lastError: String? = null,
    /** The last run's failed files with their reasons (null when the
     *  run had none - the details view only exists for a reason). */
    var lastDetails: String? = null
) {
    fun toJson(): JSONObject = JSONObject()
        .put("id", id)
        .put("tree", treeUri)
        .put("source", sourceLabel)
        .put("target", targetId ?: JSONObject.NULL)
        .put("targetName", targetLabel)
        .put("enabled", enabled)
        .put("includeExisting", includeExisting)
        .put("createdAt", createdAt)
        .put("lastRunAt", lastRunAt ?: JSONObject.NULL)
        .put("lastResult", lastResult ?: JSONObject.NULL)
        .put("lastError", lastError ?: JSONObject.NULL)
        .put("lastDetails", lastDetails ?: JSONObject.NULL)

    companion object {
        fun fromJson(o: JSONObject) = SyncRule(
            id = o.getLong("id"),
            treeUri = o.getString("tree"),
            sourceLabel = o.optString("source", "Folder"),
            targetId = if (o.isNull("target")) null else o.getLong("target"),
            targetLabel = o.optString("targetName", "Home"),
            enabled = o.optBoolean("enabled", true),
            includeExisting = o.optBoolean("includeExisting", false),
            createdAt = o.optLong("createdAt", System.currentTimeMillis()),
            lastRunAt = if (o.isNull("lastRunAt")) null else o.getLong("lastRunAt"),
            lastResult = if (o.isNull("lastResult")) null else o.getString("lastResult"),
            lastError = if (o.isNull("lastError")) null else o.getString("lastError"),
            lastDetails = if (o.isNull("lastDetails")) null else o.getString("lastDetails")
        )
    }
}

/** Rules and manifests in app-private storage. Atomic writes (tmp +
 *  rename), one manifest per rule, keyed by the source-relative path:
 *  what the last run saw of each file - size, last-modified, the
 *  server row it became (id and, when encrypted, its wrapped key). */
object SyncStore {
    fun load(filesDir: File): ArrayList<SyncRule> {
        val f = File(filesDir, "sync-rules.json")
        if (!f.exists()) return ArrayList()
        return try {
            val arr = JSONArray(f.readText())
            val out = ArrayList<SyncRule>(arr.length())
            for (i in 0 until arr.length()) out.add(SyncRule.fromJson(arr.getJSONObject(i)))
            out
        } catch (e: Throwable) {
            ArrayList()
        }
    }

    fun save(filesDir: File, rules: List<SyncRule>) {
        val arr = JSONArray()
        rules.forEach { arr.put(it.toJson()) }
        writeAtomic(File(filesDir, "sync-rules.json"), arr.toString())
    }

    fun loadManifest(filesDir: File, ruleId: Long): HashMap<String, JSONObject> {
        val f = manifestFile(filesDir, ruleId)
        val out = HashMap<String, JSONObject>()
        if (!f.exists()) return out
        try {
            val o = JSONObject(f.readText())
            for (k in o.keys()) out[k] = o.getJSONObject(k)
        } catch (e: Throwable) {
            // a torn manifest is no manifest: the next run re-baselines
            out.clear()
        }
        return out
    }

    fun saveManifest(filesDir: File, ruleId: Long, entries: Map<String, JSONObject>) {
        val o = JSONObject()
        entries.forEach { (k, v) -> o.put(k, v) }
        writeAtomic(manifestFile(filesDir, ruleId), o.toString())
    }

    /** Removing a rule drops its manifest too: a re-added pair starts
     *  at the watermark again, not against another rule's history. */
    fun dropManifest(filesDir: File, ruleId: Long) {
        manifestFile(filesDir, ruleId).delete()
    }

    private fun manifestFile(filesDir: File, ruleId: Long) =
        File(filesDir, "sync-$ruleId.json")

    private fun writeAtomic(f: File, text: String) {
        val tmp = File(f.parentFile, f.name + ".tmp")
        tmp.writeText(text)
        if (!tmp.renameTo(f)) {
            f.writeText(text)
            tmp.delete()
        }
    }
}

/** The rules engine: one walk of the source tree per run. */
object SyncEngine {

    /** The verdict of one run, formatted straight into the rule. */
    data class Report(
        val uploaded: Int,
        val updated: Int,
        /** Seen and unchanged: files that already sit on the server. */
        val skipped: Int,
        /** Watermark baselines: files the folder already had when the
         *  rule was made - never uploaded, and now named as such. */
        val baselined: Int,
        val failed: Int,
        /** The first twenty failures as "file - reason" (the details
         *  view's content; the count in `failed` covers the rest). */
        val failures: List<String>,
        val error: String?
    ) {
        fun summary(): String = buildString {
            append(uploaded).append(" uploaded, ")
            append(updated).append(" changed, ")
            append(skipped).append(" unchanged")
            if (baselined > 0) append(", ").append(baselined).append(" baselined")
            if (failed > 0) append(", ").append(failed).append(" failed")
        }

        /** The summary plus every failed file with its reason - the
         *  answer to "why did nothing happen" without a log file. */
        fun details(): String = buildString {
            append(summary())
            failures.forEach { append("\n- ").append(it) }
            val more = failed - failures.size
            if (more > 0) append("\n... and ").append(more).append(" more")
        }
    }

    /** What pushFile created: the row and - when the folder is keyed -
     *  the wrapped key the manifest remembers for later overwrites
     *  (the row's name becomes a blob under names_enc, so the id is
     *  the only stable handle there is). */
    data class Created(val id: Long, val encKey: String?)

    /** The manual upload's core, shared: create, the names_enc rename
     *  dance, a fresh file key under the folder's, the PUT - and a
     *  discard when any of it fails, so no half-written row stays. */
    /** Where an upload's bytes come from - a stream the push opens
     *  itself (possibly twice: the head for the capture date, then the
     *  body). A URI and a file are both happy with this shape. */
    fun interface Source {
        fun open(): java.io.InputStream
    }

    /** Plaintext bytes per streaming chunk - fxcrypto's CHUNK_SIZE, the
     *  value the header announces. */
    const val ENC_CHUNK = 4 * 1024 * 1024

    /** The encrypted write, streamed: the header plus one sealed chunk
     *  at a time - memory stays at one chunk whatever the file's size
     *  (the FXE1 format was built for exactly this; only the old API
     *  demanded the whole plaintext at once). */
    /** The streaming FXE1 write: header, then 4 MiB chunks, into the
     *  same `putContentRaw` every other write takes. Public for the
     *  office round-trip of an encrypted row (office.md section 16),
     *  which re-encrypts the engine's save here. */
    fun putEncrypted(
        c: ApiClient,
        id: Long,
        fileKey: ByteArray,
        wrappedKey: String,
        dropHistory: Boolean,
        source: Source
    ): JSONObject {
        val header = FxCore.encryptHeader(fileKey)
        return c.putContentRaw(id, wrappedKey, dropHistory) { out ->
            out.write(header)
            var index = 0
            source.open().use { input ->
                val buf = ByteArray(ENC_CHUNK)
                while (true) {
                    var n = 0
                    while (n < buf.size) {
                        val r = input.read(buf, n, buf.size - n)
                        if (r <= 0) break
                        n += r
                    }
                    if (n <= 0) break
                    out.write(
                        FxCore.encryptChunk(
                            id, fileKey, header, index,
                            if (n == buf.size) buf else buf.copyOf(n)
                        )
                    )
                    index++
                }
            }
        }
    }

    fun pushFile(
        c: ApiClient,
        rk: ByteArray?,
        target: Long?,
        name: String,
        source: Source,
        size: Long,
        namesEnc: Boolean,
        encrypt: Boolean
    ): Created {
        val parentKey = if (rk == null) null else Chain.ensureKey(c, rk, target)
        // The capture date lives in the head; only the head is read.
        val taken = source.open().use { input ->
            captureDateOf(readHead(input, 262_144))
        }
        val temp = if (namesEnc) {
            "n" + java.util.Base64.getUrlEncoder()
                .encodeToString(Chain.randomBytes(16))
        } else {
            null
        }
        val id = c.createFile(target, temp ?: name, taken)
        try {
            if (temp != null && parentKey != null) {
                val wrapped = FxCore.wrapChild(
                    parentKey, id, name.toByteArray(Charsets.UTF_8)
                )
                c.rename(
                    id,
                    java.util.Base64.getUrlEncoder().encodeToString(wrapped)
                )
            }
            val reply = if (parentKey != null && encrypt) {
                val fileKey = Chain.randomBytes(32)
                val wrappedKey = FxCore.wrapChild(parentKey, id, fileKey)
                putEncrypted(
                    c, id, fileKey,
                    java.util.Base64.getEncoder().encodeToString(wrappedKey),
                    dropHistory = false, source
                )
            } else {
                // The switch is off (or the vault holds no key): the
                // bytes travel as they are. A folder that demands the
                // key (the zone rule) refuses this write server-side -
                // the honest backstop for an accidental off.
                c.putContentStream(id, source.open(), size, null)
            }
            val enc = reply.optJSONObject("entry")?.optString("enc_key")
                ?.takeIf { it.isNotEmpty() }
            return Created(id, enc)
        } catch (e: Throwable) {
            c.discard(id)
            throw e
        }
    }

    /** The first `max` bytes of a stream - enough for the capture date. */
    private fun readHead(input: java.io.InputStream, max: Int): ByteArray {
        val buf = java.io.ByteArrayOutputStream()
        val tmp = ByteArray(8192)
        while (buf.size() < max) {
            val n = input.read(tmp)
            if (n <= 0) break
            buf.write(tmp, 0, n)
        }
        return buf.toByteArray()
    }

    /** A changed file overwrites its recorded row - the editor's save
     *  path: the same wrapped key back for an encrypted row (the
     *  history keeps opening), a plaintext row under a keyed folder
     *  promotes with history=drop, plain stays plain. The server pins
     *  the previous bytes as a version instead of a second row. */
    private fun overwrite(
        c: ApiClient,
        rk: ByteArray?,
        parentKey: ByteArray?,
        id: Long,
        encKey: String?,
        name: String,
        source: Source,
        size: Long,
        encrypt: Boolean
    ): String? {
        if (encKey != null) {
            // An encrypted row must stay encrypted: without the parent's
            // key this is a hard stop, never a plaintext write over it.
            val pk = parentKey ?: throw RuntimeException("Locked - unlock first")
            val contentKey = FxCore.unwrapChild(pk, id, encKey)
            putEncrypted(c, id, contentKey, encKey, dropHistory = false, source)
            return encKey
        }
        if (encrypt && rk != null && parentKey != null) {
            // The editor's zone write: a plaintext row under a keyed
            // folder turns to ciphertext, its plaintext history going
            // with the plaintext.
            val fileKey = Chain.randomBytes(32)
            val newWrapped = FxCore.wrapChild(parentKey, id, fileKey)
            val reply = putEncrypted(
                c, id, fileKey,
                java.util.Base64.getEncoder().encodeToString(newWrapped),
                dropHistory = true, source
            )
            return reply.optJSONObject("entry")?.optString("enc_key")
                ?.takeIf { it.isNotEmpty() }
                ?: java.util.Base64.getEncoder().encodeToString(newWrapped)
        }
        c.putContentStream(id, source.open(), size, null)
        return null
    }

    /** One rule, one run: walk the source tree, compare each file
     *  against the manifest, create what is new and overwrite what
     *  changed. The watermark (rule.createdAt) baselines the files a
     *  folder already had when the rule was made - an old camera roll
     *  does not dump itself on the first run - and from then on it is
     *  new-or-changed only. A per-file failure counts, keeps its
     *  message and continues: one unreadable photo must not kill
     *  auto-upload forever. Serialized against every other run (the
     *  periodic worker and a manual "Sync now" share these files).
     */
    @Synchronized
    fun runRule(
        c: ApiClient,
        rk: ByteArray?,
        rule: SyncRule,
        resolver: ContentResolver,
        filesDir: File,
        encrypt: Boolean,
        progress: (String) -> Unit
    ): Report {
        var uploaded = 0
        var updated = 0
        var skipped = 0
        var baselined = 0
        var failed = 0
        var lastError: String? = null
        val failures = ArrayList<String>()
        val treeUri = Uri.parse(rule.treeUri)
        val manifest = SyncStore.loadManifest(filesDir, rule.id)

        // The target's own names_enc flag: the rename dance keys off
        // the folder being written to, never off the folder the user
        // happens to be standing in.
        val namesEnc = if (rk != null && rule.targetId != null) {
            try {
                val br = c.get("/api/files/breadcrumb?id=${rule.targetId}")
                val crumbs =
                    if (br.code == 200) JSONObject(br.body).getJSONArray("breadcrumbs")
                    else JSONArray()
                crumbs.length() > 0 &&
                    crumbs.getJSONObject(crumbs.length() - 1).optInt("name_enc", 0) == 1
            } catch (e: Throwable) {
                false
            }
        } else false

        // The parent's key, resolved once per server folder below.
        val parentKeys = HashMap<Long?, ByteArray?>()
        fun parentKeyOf(folderId: Long?): ByteArray? {
            if (rk == null) return null
            if (folderId in parentKeys) return parentKeys[folderId]
            val key = try {
                Chain.keyFor(c, rk, folderId)
            } catch (e: Throwable) {
                null
            }
            parentKeys[folderId] = key
            return key
        }

        fun note(name: String, e: Throwable) {
            failed++
            lastError = e.message ?: "Sync failed"
            if (failures.size < 20) {
                failures.add("$name - ${e.message ?: "failed"}")
            }
        }

        fun walk(sourceDoc: String, prefix: String, serverParent: Long?) {
            val children = DocumentsContract.buildChildDocumentsUriUsingTree(
                treeUri, sourceDoc
            )
            resolver.query(
                children,
                arrayOf(
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE,
                    DocumentsContract.Document.COLUMN_SIZE,
                    DocumentsContract.Document.COLUMN_LAST_MODIFIED
                ),
                null, null, null
            )?.use { cur ->
                while (cur.moveToNext()) {
                    val docId = cur.getString(0)
                    val name = cur.getString(1) ?: continue
                    val mime = cur.getString(2)
                    val size = if (cur.isNull(3)) -1L else cur.getLong(3)
                    val mtime = if (cur.isNull(4)) -1L else cur.getLong(4)
                    val path = if (prefix.isEmpty()) name else "$prefix/$name"
                    if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                        val cached = manifest[path]
                        val folderId =
                            if (cached != null && !cached.isNull("id")) {
                                cached.getLong("id")
                            } else {
                                try {
                                    c.createFolder(serverParent, name).also { id ->
                                        manifest[path] = JSONObject()
                                            .put("id", id)
                                            .put("d", true)
                                    }
                                } catch (e: Throwable) {
                                    note(name, e)
                                    null
                                }
                            }
                        if (folderId != null) walk(docId, path, folderId)
                        continue
                    }
                    val entry = manifest[path]
                    val synced = entry != null && !entry.isNull("id")
                    val unchanged = entry != null &&
                        entry.optLong("s") == size && entry.optLong("m") == mtime
                    // Seen and unchanged: a file that synced before, or a
                    // baselined one while the watermark stands. The rule's
                    // "Upload existing files" switch lifts the watermark -
                    // the camera-roll case, where the files that predate
                    // the rule are exactly what should go up.
                    if (unchanged && (synced || !rule.includeExisting)) {
                        if (synced) skipped++ else baselined++
                        continue
                    }
                    if (entry == null && !rule.includeExisting &&
                        mtime in 1..rule.createdAt
                    ) {
                        // The watermark: files the folder already had
                        // become the baseline without an upload; edited
                        // later, they upload like any change.
                        manifest[path] = JSONObject().put("s", size).put("m", mtime)
                        baselined++
                        continue
                    }
                    progress(name)
                    try {
                        val childUri =
                            DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                        // The plain path streams (a clip is hundreds of MB
                        // and the server is the one with the disk); only an
                        // encrypted upload buffers, and then only inside
                        // pushFile/overwrite where the branch is.
                        val source = Source {
                            resolver.openInputStream(childUri)
                                ?: throw RuntimeException("Cannot read $name")
                        }
                        val wasSynced = entry != null && !entry.isNull("id")
                        val created = if (wasSynced) {
                            val newEnc = overwrite(
                                c, rk, parentKeyOf(serverParent),
                                entry.getLong("id"),
                                entry.optString("enc").takeIf { it.isNotEmpty() },
                                name, source, size, encrypt
                            )
                            Created(entry.getLong("id"), newEnc)
                        } else {
                            pushFile(c, rk, serverParent, name, source, size, namesEnc, encrypt)
                        }
                        val fresh = JSONObject()
                            .put("s", size)
                            .put("m", mtime)
                            .put("id", created.id)
                        if (created.encKey != null) fresh.put("enc", created.encKey)
                        manifest[path] = fresh
                        if (wasSynced) updated++ else uploaded++
                    } catch (e: Throwable) {
                        note(name, e) // the old manifest entry survives: retried
                    }
                }
            }
        }

        try {
            val rootDoc = DocumentsContract.getTreeDocumentId(treeUri)
            walk(rootDoc, "", rule.targetId)
        } catch (e: Throwable) {
            note("(tree)", e) // the tree itself is gone or unreadable
        }
        SyncStore.saveManifest(filesDir, rule.id, manifest)
        return Report(uploaded, updated, skipped, baselined, failed, failures, lastError)
    }
}

/** The periodic catch-up: same engine, off the UI. A cold process has
 *  no session (skipped silently - the next app-open run refreshes the
 *  status) and, for an encrypted account, no root key (said on the
 *  rule instead of being worked around: keys never touch storage). */
class FolderSyncWorker(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
    override fun doWork(): Result {
        val filesDir = applicationContext.filesDir
        val rules = SyncStore.load(filesDir).filter { it.enabled }
        if (rules.isEmpty()) return Result.success()
        val prefs =
            applicationContext.getSharedPreferences("fxcloud", Context.MODE_PRIVATE)
        val base = prefs.getString("base", "") ?: ""
        val token = prefs.getString("session", null)
        if (base.isEmpty() || token == null) return Result.success()
        val c = ApiClient(base).withSession(token)
        val encrypted = try {
            c.keysOrNull() != null
        } catch (e: Throwable) {
            return Result.success() // session gone or offline: stop quietly
        }
        val rk = SyncKeys.rk
        if (encrypted && rk == null) {
            for (rule in rules) {
                rule.lastError = "Locked - open the app to sync"
            }
            SyncStore.save(filesDir, rules)
            return Result.success()
        }
        val resolver = applicationContext.contentResolver
        for (rule in rules) {
            try {
                val report = SyncEngine.runRule(
                    c, rk, rule, resolver, filesDir,
                    prefs.getBoolean("encrypt_uploads", true)
                ) {}
                rule.lastRunAt = System.currentTimeMillis()
                rule.lastResult = report.summary()
                rule.lastError = report.error
                rule.lastDetails =
                    if (report.failures.isNotEmpty()) report.details() else null
            } catch (e: Throwable) {
                rule.lastError = e.message ?: "Sync failed"
            }
            SyncStore.save(filesDir, SyncStore.load(filesDir).map { old ->
                if (old.id == rule.id) rule else old
            })
        }
        return Result.success()
    }

    companion object {
        private const val WORK = "folder-sync"

        /** Enqueue the hourly catch-up once (KEEP: no second worker
         *  ever piles up). The platform's 15-minute floor was the first
         *  choice and Play's battery notice disagreed - an hour of
         *  background catch-up is plenty when a manual sync button
         *  exists for the fast path. */
        fun enqueue(ctx: Context) {
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(
                WORK,
                ExistingPeriodicWorkPolicy.REPLACE,
                PeriodicWorkRequestBuilder<FolderSyncWorker>(60, TimeUnit.MINUTES)
                    .build()
            )
        }
    }
}
