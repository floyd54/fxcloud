package de.frischux.fxcloud

import java.net.HttpURLConnection
import java.net.URLEncoder
import java.net.URL
import org.json.JSONArray
import org.json.JSONObject

/**
 * The REST client: the same endpoints and the same `fxcloud_session`
 * cookie the browser uses (concepts/android.md A6 - the server cannot
 * tell the difference and needs no change).
 *
 * Synchronous by design: every call runs on a background thread the
 * screens provide, so the skeleton carries no coroutine dependency.
 */
class ApiClient(var baseUrl: String) {

    /** The session token, kept exactly like the browser keeps its cookie. */
    var sessionCookie: String? = null

    data class Reply(
        val code: Int,
        val body: String,
        val setCookie: String?,
        /** X-Tree-Stamp: the tree's newest write on search responses
         *  (concepts/search.md section 12) - the freshness signal for
         *  the index. */
        val treeStamp: String? = null
    )

    companion object {
        /** The version in every tile URL: the thumbnail answer is
         *  immutable for a year, so a client that already fetched a tile
         *  would never see a changed pipeline again (the web's crooked
         *  tiles surviving the EXIF-rotation fix). Bump whenever the
         *  thumbnailer changes. */
        private const val THUMB_V = 1
        /** Accept a bare host like a browser's address bar: anything
         *  without a scheme becomes https (a scheme-less value would
         *  otherwise become a file: URL and blow up on the connection). */
        fun normalizeBaseUrl(raw: String): String {
            val b = raw.trim().trimEnd('/')
            return if (b.startsWith("http://") || b.startsWith("https://")) b
            else "https://$b"
        }
    }

    private fun openRaw(path: String, method: String, readTimeoutMs: Int): HttpURLConnection {
        val conn = URL(normalizeBaseUrl(baseUrl) + path).openConnection()
        if (conn !is HttpURLConnection) {
            // Only reachable for a scheme we do not speak (ftp:, file:)
            // - a clear sentence instead of a ClassCastException.
            throw java.io.IOException("Not an http(s) address: $baseUrl")
        }
        conn.requestMethod = method
        conn.connectTimeout = 10_000
        conn.readTimeout = readTimeoutMs
        sessionCookie?.let { conn.setRequestProperty("Cookie", "fxcloud_session=$it") }
        return conn
    }

    private fun open(path: String, method: String, body: String?): HttpURLConnection {
        val conn = openRaw(path, method, 15_000)
        if (body != null) {
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json")
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
        }
        return conn
    }

    private fun read(conn: HttpURLConnection): Reply {
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
        val setCookie = conn.getHeaderField("Set-Cookie")
        val treeStamp = conn.getHeaderField("X-Tree-Stamp")
        conn.disconnect()
        return Reply(code, body, setCookie, treeStamp)
    }

    fun post(path: String, json: JSONObject): Reply = read(open(path, "POST", json.toString()))
    fun get(path: String): Reply = read(open(path, "GET", null))

    /** POST /api/login; keeps the session cookie on success. */
    fun login(user: String, password: String): Reply {
        val reply = post("/api/login", JSONObject().put("username", user).put("password", password))
        if (reply.code == 200) rememberSession(reply)
        return reply
    }

    // ------------------------------------------------- admin: groups + users

    /** One group member as the admin dialog shows them (0 member,
     *  1 manager - groups.md section4). */
    data class GroupMember(
        val userId: Long,
        val username: String,
        val displayName: String,
        val role: Long
    )

    /** A group card: identity, quota against consumption, members. */
    data class GroupInfo(
        val id: Long,
        val name: String,
        val quotaBytes: Long,
        val usedBytes: Long,
        val createdByName: String?,
        val members: List<GroupMember>
    )

    /** One account, for the member picker (admin only). */
    data class UserRow(
        val id: Long,
        val username: String,
        val displayName: String,
        val active: Boolean,
        /** The recovery chain's premise: which address a reset would go
         *  to, and whether it is confirmed (only a confirmed one can). */
        val email: String,
        val emailVerified: Boolean
    )

    /** GET /api/admin/groups - a bare JSON array of GroupInfo. */
    fun groupList(): List<GroupInfo> {
        val reply = get("/api/admin/groups")
        if (reply.code != 200) serverError(reply, "Groups")
        val arr = JSONArray(reply.body)
        val out = ArrayList<GroupInfo>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            val members = o.optJSONArray("members") ?: JSONArray()
            val ms = ArrayList<GroupMember>(members.length())
            for (j in 0 until members.length()) {
                val m = members.getJSONObject(j)
                ms.add(
                    GroupMember(
                        m.optLong("user_id", -1),
                        m.optString("username", ""),
                        m.optString("display_name", ""),
                        m.optLong("role", 0)
                    )
                )
            }
            out.add(
                GroupInfo(
                    o.optLong("id", -1),
                    o.optString("name", ""),
                    o.optLong("quota_bytes", 0),
                    o.optLong("used_bytes", 0),
                    if (o.isNull("created_by_name")) null
                    else o.optString("created_by_name"),
                    ms
                )
            )
        }
        return out
    }

    /** GET /api/admin/users - the member picker's accounts. */
    fun userList(): List<UserRow> {
        val reply = get("/api/admin/users")
        if (reply.code != 200) serverError(reply, "Users")
        val arr = JSONArray(reply.body)
        val out = ArrayList<UserRow>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            out.add(
                UserRow(
                    o.optLong("id", -1),
                    o.optString("username", ""),
                    o.optString("display_name", ""),
                    o.optBoolean("is_active", false),
                    o.optString("email", ""),
                    o.optBoolean("email_verified", false)
                )
            )
        }
        return out
    }

    /** One of my groups as GET /api/groups lists it (the member
     *  view: id, name, role - enough for the group-folder picker). */
    data class MyGroup(
        val id: Long,
        val name: String,
        val role: Long
    )

    /** GET /api/groups - a bare JSON array of MyGroup. */
    fun myGroups(): List<MyGroup> {
        val reply = get("/api/groups")
        if (reply.code != 200) serverError(reply, "My groups")
        val arr = JSONArray(reply.body)
        val out = ArrayList<MyGroup>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            out.add(MyGroup(o.getLong("id"), o.getString("name"), o.optLong("role", 0)))
        }
        return out
    }

    /** One of the caller's public links (public_links.md): the
     *  overview never carries a token - only its sha256 is stored. */
    data class PublicLink(
        val id: Long,
        val label: String,
        val permissionNames: List<String>,
        val expiryMode: String,
        val expiresAt: String?,
        val lastAccessAt: String?,
        val downloadCount: Long,
        /** The only password fact that leaves the server (section 14):
         *  a yes/no - never the hash, never the secret. */
        val hasPassword: Boolean
    )

    /** GET /api/links?file_id= - one row's links, newest first. */
    fun linksFor(fileId: Long): List<PublicLink> {
        val reply = get("/api/links?file_id=$fileId")
        if (reply.code != 200) serverError(reply, "Public links")
        val arr = JSONObject(reply.body).getJSONArray("links")
        val out = ArrayList<PublicLink>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            val names = o.optJSONArray("permission_names") ?: JSONArray()
            val ns = ArrayList<String>(names.length())
            for (j in 0 until names.length()) ns.add(names.getString(j))
            out.add(
                PublicLink(
                    id = o.getLong("id"),
                    label = o.optString("label", ""),
                    permissionNames = ns,
                    expiryMode = o.optString("expiry_mode", "rolling"),
                    expiresAt = if (o.isNull("expires_at")) null else o.getString("expires_at"),
                    lastAccessAt =
                        if (o.isNull("last_access_at")) null else o.getString("last_access_at"),
                    downloadCount = o.optLong("download_count", 0),
                    hasPassword = o.optBoolean("has_password", false)
                )
            )
        }
        return out
    }

    /** POST /api/links - mint a link; the absolute visitor URL in
     *  the answer is the only time the token exists in the clear
     *  (the server keeps its sha256). Its refusals - encrypted or
     *  name-encrypted rows - come back as the usual error text. */
    fun linkCreate(
        fileId: Long,
        permissions: Long,
        expiryMode: String,
        expiresInDays: Long?,
        label: String?,
        password: String?
    ): String {
        val body = JSONObject()
            .put("file_id", fileId)
            .put("permissions", permissions)
            .put("expiry_mode", expiryMode)
        if (expiresInDays != null) body.put("expires_in_days", expiresInDays)
        if (!label.isNullOrBlank()) body.put("label", label)
        // Empty means an open link (the server treats it as absent).
        if (!password.isNullOrBlank()) body.put("password", password)
        val reply = post("/api/links", body)
        if (reply.code !in 200..299) serverError(reply, "Create link")
        val path = JSONObject(reply.body).getString("url")
        return baseUrl.trimEnd('/') + path
    }

    /** DELETE /api/links/{id} - revoke (owner only). */
    fun linkRevoke(id: Long) = del("/api/links/$id", "Revoke link")

    /** POST /api/admin/groups {name, quota_bytes} - the creator
     *  becomes the group's first manager (server-side, groups.md). */
    fun groupCreate(name: String, quotaBytes: Long) {
        val body = JSONObject().put("name", name).put("quota_bytes", quotaBytes)
        val reply = post("/api/admin/groups", body)
        if (reply.code !in 200..299) serverError(reply, "Create group")
    }

    /** PUT /api/admin/groups/{id} - partial update: each field present
     *  is written on its own (the web sends {name} for a rename). */
    fun groupRename(id: Long, name: String) {
        val body = JSONObject().put("name", name)
        val reply = read(open("/api/admin/groups/$id", "PUT", body.toString()))
        if (reply.code !in 200..299) serverError(reply, "Rename group")
    }

    fun groupSetQuota(id: Long, quotaBytes: Long) {
        val body = JSONObject().put("quota_bytes", quotaBytes)
        val reply = read(open("/api/admin/groups/$id", "PUT", body.toString()))
        if (reply.code !in 200..299) serverError(reply, "Set quota")
    }

    /** DELETE /api/admin/groups/{id} - refused with409 while members
     *  or files remain; the server's message becomes the dialog text. */
    fun groupDelete(id: Long) = del("/api/admin/groups/$id", "Delete group")

    /** POST /admin/groups/{id}/members {username, role} - adding by
     *  name, exactly like the web's card input. */
    fun groupAddMember(id: Long, username: String, role: Long) {
        val body = JSONObject().put("username", username).put("role", role)
        val reply = post("/api/admin/groups/$id/members", body)
        if (reply.code !in 200..299) serverError(reply, "Add member")
    }

    fun groupSetRole(id: Long, userId: Long, role: Long) {
        val body = JSONObject().put("role", role)
        val reply =
            read(open("/api/admin/groups/$id/members/$userId", "PUT", body.toString()))
        if (reply.code !in 200..299) serverError(reply, "Set role")
    }

    fun groupRemoveMember(id: Long, userId: Long) =
        del("/api/admin/groups/$id/members/$userId", "Remove member")

    /** DELETE with the refusal shape of the version delete: the
     *  server's error text (a409's reason) over the bare status. */
    private fun del(path: String, what: String) {
        val conn = openRaw(path, "DELETE", 15_000)
        val code = conn.responseCode
        if (code !in 200..299) {
            val body = conn.errorStream?.bufferedReader()?.use { it.readText() } ?: ""
            conn.disconnect()
            val msg = try {
                JSONObject(body).optString("error")
            } catch (e: Throwable) {
                ""
            }
            throw java.io.IOException(
                if (msg.isNotEmpty()) "$what: $msg" else "$what ($code)"
            )
        }
        conn.inputStream.use { it.readBytes() }
        conn.disconnect()
    }

    /** GET /api/login-banner - the deployment's notice for this
     *  login screen; empty when the server has none. The device's
     *  system language rides along (?lang=): the server answers in
     *  it when the deployment carries that version, and falls back
     *  to English otherwise - an unsupported language is English. */
    fun loginBanner(): String {
        val reply = get(
            "/api/login-banner?lang=" + java.util.Locale.getDefault().language
        )
        if (reply.code != 200) return ""
        return try {
            JSONObject(reply.body).optString("banner", "")
        } catch (e: Throwable) {
            ""
        }
    }

    /** POST /api/register - the web's register tab: an active account
     *  comes back with its session cookie (200), a pending one with202
     *  and no cookie; both answers are the caller's to interpret. */
    fun register(user: String, password: String, displayName: String?): Reply {
        val body = JSONObject()
            .put("username", user)
            .put("password", password)
        if (displayName != null) body.put("display_name", displayName)
        val reply = post("/api/register", body)
        if (reply.code == 200) rememberSession(reply)
        return reply
    }

    /** Restore a stored token (app start) without a network call. */
    fun withSession(token: String): ApiClient {
        sessionCookie = token
        return this
    }

    private fun rememberSession(reply: Reply) {
        // First Set-Cookie is the session: "fxcloud_session=...; Path=/..."
        val raw = reply.setCookie ?: return
        val token = raw.split(";").first().substringAfter("fxcloud_session=", "").trim()
        if (token.isNotEmpty()) sessionCookie = token
    }

    /** Who am I: id (mount detection), username - the grantee the
     *  share AAD binds to - the account's auto-unlock switch
     *  (server-side flag of DECISION 7), the display name and theme
     *  (empty theme = system), flat JSON from GET /api/me. */
    data class Me(
        val id: Long,
        val username: String,
        val autoUnlock: Boolean,
        val displayName: String,
        val theme: String,
        val isAdmin: Boolean
    )

    fun me(): Me {
        val reply = get("/api/me")
        require(reply.code == 200) { "session expired (${reply.code})" }
        val o = JSONObject(reply.body)
        return Me(
            o.optLong("id", -1),
            o.optString("username", ""),
            o.optBoolean("auto_unlock", false),
            o.optString("display_name", ""),
            o.optString("theme", ""),
            o.optBoolean("is_admin", false)
        )
    }

    /**
     * PUT /api/me - the settings dialog's sections save independently,
     * so only the fields present move (the server answers "nothing to
     * update" for an empty body). Returns the updated me().
     */
    fun updateMe(
        displayName: String? = null,
        autoUnlock: Boolean? = null
    ): Me {
        val body = JSONObject()
        if (displayName != null) body.put("display_name", displayName)
        if (autoUnlock != null) body.put("auto_unlock", autoUnlock)
        require(body.length() > 0) { "nothing to update" }
        val conn = open("/api/me", "PUT", body.toString())
        val reply = read(conn)
        if (reply.code != 200) serverError(reply, "Settings")
        val o = JSONObject(reply.body)
        return Me(
            o.optLong("id", -1),
            o.optString("username", ""),
            o.optBoolean("auto_unlock", false),
            o.optString("display_name", ""),
            o.optString("theme", ""),
            o.optBoolean("is_admin", false)
        )
    }

    /** PUT /api/me/password - the current password has to match, the
     *  new one is at least8 characters (the web's settings dialog). */
    fun changePassword(current: String, new: String) {
        val body = JSONObject()
            .put("current_password", current)
            .put("new_password", new)
        val reply = open("/api/me/password", "PUT", body.toString()).let { read(it) }
        if (reply.code != 200) serverError(reply, "Password")
    }

    /**
     * GET /api/files/download?id= - the raw bytes: the FXE1 container
     * when the row is encrypted (the server answers octet-stream, it
     * cannot read them), the plaintext with its mime otherwise.
     */
    /** POST /api/feedback - the tester's note to the admin mailbox (the
     *  ticked checklist items travel as codes; the server names them in
     *  the mail). */
    fun feedback(text: String, tried: List<String>) {
        val body = JSONObject().put("text", text).put("tried", JSONArray(tried))
        val reply = post("/api/feedback", body)
        if (reply.code != 200) serverError(reply, "Feedback")
    }

    /** POST /api/office/start - mint one WOPI session (concepts/office.md
     *  5): the response carries the target URL, the token and the embed
     *  flow the caller renders. */
    fun officeStart(id: Long): JSONObject {
        val reply = post("/api/office/start", JSONObject().put("id", id))
        if (reply.code != 200) serverError(reply, "Office")
        return JSONObject(reply.body)
    }

    /** GET /api/search?q= - filenames and plaintext full-text across
     *  every readable root (concepts/search.md). The response carries
     *  the listing's rows plus `match` ("name"|"text"), `snippet` and
     *  a `truncated` flag when a cap bit. `regex` switches the matcher
     *  to the crate's linear-time patterns (section 7). */
    fun search(query: String, regex: Boolean = false): JSONObject {
        val q = java.net.URLEncoder.encode(query.trim(), "UTF-8")
        val mode = if (regex) "&mode=regex" else ""
        val reply = get("/api/search?q=$q$mode")
        if (reply.code != 200) serverError(reply, "Search")
        lastTreeStamp = reply.treeStamp
        return JSONObject(reply.body)
    }

    /** The stamp of the last search response (section 12's freshness
     *  signal) - read via searchStamp() right after search(). */
    @Volatile
    private var lastTreeStamp: String? = null

    /** The tree stamp a search response carries (section 12): the
     *  index's freshness signal. Call after search(). */
    fun searchStamp(): String? = lastTreeStamp

    /** GET /api/search/tree - every readable row for the index build:
     *  the same walk as the search, with the server's own text flag. */
    fun searchTree(): JSONObject {
        val reply = get("/api/search/tree")
        if (reply.code != 200) serverError(reply, "Search")
        return JSONObject(reply.body)
    }

    /** The account's encrypted index as the server holds it, or null
     *  before the first store (404). */
    data class IndexBlob(val env: String, val stamp: String?)

    fun searchIndexGet(): IndexBlob? {
        val conn = openRaw("/api/search/index", "GET", 60_000)
        val code = conn.responseCode
        val stamp = conn.getHeaderField("X-Tree-Stamp")
        if (code == 404) {
            conn.disconnect()
            return null
        }
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
        conn.disconnect()
        if (code !in 200..299) throw RuntimeException("index: $code")
        return IndexBlob(body, stamp)
    }

    /** PUT /api/search/index - the client's sealed index; returns the
     *  fresh tree stamp. The server answers 413 above its ceiling. */
    fun searchIndexPut(env: String): String? {
        val conn = openRaw("/api/search/index", "PUT", 120_000)
        conn.doOutput = true
        conn.setRequestProperty("Content-Type", "application/octet-stream")
        conn.outputStream.use { it.write(env.toByteArray(Charsets.UTF_8)) }
        val code = conn.responseCode
        // The PUT answers {ok, stamp} in the body (no header there).
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
        conn.disconnect()
        if (code !in 200..299) {
            throw RuntimeException(JSONObject(body).optString("error", "index: $code"))
        }
        val stamp = JSONObject(body).optString("stamp")
        return if (stamp.isBlank()) null else stamp
    }

    /** POST /api/office/enc-source - the decrypted source of an encrypted
     *  row, for the engine to edit (office.md section 16). The server
     *  holds it in memory only, for the editing session. */
    fun officeEncSource(id: Long, source: ByteArray) {
        val conn = openRaw("/api/office/enc-source?id=$id", "POST", 120_000)
        conn.doOutput = true
        conn.setRequestProperty("Content-Type", "application/octet-stream")
        conn.outputStream.use { it.write(source) }
        val reply = read(conn)
        if (reply.code != 200) serverError(reply, "Office")
    }

    /** GET /api/office/enc-result - the engine's latest save, or null
     *  when nothing was saved yet (404). */
    fun officeEncResult(id: Long): ByteArray? {
        val conn = openRaw("/api/office/enc-result?id=$id", "GET", 60_000)
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val bytes = stream?.use { it.readBytes() } ?: ByteArray(0)
        conn.disconnect()
        if (code == 404) return null
        if (code !in 200..299) throw RuntimeException("office result: $code")
        return bytes
    }

    /** POST /api/office/enc-close - the browser walked away (or wrote):
     *  the plaintext leaves the server. */
    fun officeEncClose(id: Long) {
        val conn = openRaw("/api/office/enc-close?id=$id", "POST", 15_000)
        conn.doOutput = true
        conn.outputStream.use { it.write(ByteArray(0)) }
        read(conn)
    }

    /** GET /api/files/download - the body straight to a file. Media
     *  streams to disk (no memory ceiling, no preview cap); everything
     *  else uses the in-memory `download`. */
    fun downloadToFile(id: Long, file: java.io.File) {
        val conn = open("/api/files/download?id=$id", "GET", null)
        try {
            if (conn.responseCode != 200) {
                throw RuntimeException("Download failed (${conn.responseCode})")
            }
            conn.inputStream.use { input ->
                file.outputStream().use { output -> input.copyTo(output) }
            }
        } finally {
            conn.disconnect()
        }
    }

    /** GET a download straight into a caller's stream (the save-to-device
     *  flow): a file's bytes, or the server's zip for a folder. The stream
     *  stays the caller's - nothing buffers the whole body here. */
    fun downloadTo(path: String, out: java.io.OutputStream) {
        val conn = open(path, "GET", null)
        try {
            if (conn.responseCode != 200) {
                throw RuntimeException("Download failed (${conn.responseCode})")
            }
            conn.inputStream.use { input -> input.copyTo(out) }
        } finally {
            conn.disconnect()
        }
    }

    /** GET /api/files/thumb - a resized JPEG for the grid's tiles
     *  (null when the row has no thumbnail: encrypted, non-image,
     *  unreadable - the tile keeps its icon). */
    fun thumb(id: Long, max: Int, size: Long): ByteArray? {
        val conn = open("/api/files/thumb?id=$id&max=$max&sz=$size&v=$THUMB_V", "GET", null)
        val code = conn.responseCode
        if (code != 200) {
            conn.disconnect()
            return null
        }
        val bytes = conn.inputStream.use { it.readBytes() }
        conn.disconnect()
        return bytes
    }

    fun download(id: Long): ByteArray {
        val conn = open("/api/files/download?id=$id", "GET", null)
        val code = conn.responseCode
        if (code !in 200..299) {
            conn.disconnect()
            throw java.io.IOException("download failed ($code)")
        }
        val bytes = conn.inputStream.use { it.readBytes() }
        conn.disconnect()
        return bytes
    }

    /** Fail with the server's own message when it sent one. */
    private fun serverError(reply: Reply, what: String): Nothing {
        val msg = try {
            JSONObject(reply.body).optString("error")
        } catch (e: Throwable) {
            ""
        }
        throw java.io.IOException(
            if (msg.isNotEmpty()) "$what: $msg" else "$what (${reply.code})"
        )
    }

    /** POST /api/files/folder {parent_id, name} - a new empty folder
     *  (the temp+rename dance for names-at-rest happens in the caller,
     *  like the web's newFolder). `group` bootstraps a group's
     *  top-level folder: allowed with parent null only, exactly like
     *  the web's new-group dialog (groups.md section 6). Returns the
     *  new id. */
    fun createFolder(parentId: Long?, name: String, group: Long? = null): Long {
        val body = JSONObject()
        if (parentId == null) {
            body.put("parent_id", JSONObject.NULL)
        } else {
            body.put("parent_id", parentId)
        }
        body.put("name", name)
        if (group != null) body.put("group", group)
        val reply = post("/api/files/folder", body)
        if (reply.code != 200) serverError(reply, "Create folder")
        return JSONObject(reply.body).getJSONObject("entry").getLong("id")
    }

    /** POST /api/files/file - a new empty row (blob included); parent
     *  null = root. The id comes back for the two-phase write. A
     *  `takenAt` (naive "YYYY-MM-DDTHH:MM:SS") is the capture date the
     *  client read from plaintext the server never sees (encrypted
     *  uploads) - the timeline groups by it. */
    fun createFile(parentId: Long?, name: String, takenAt: String? = null): Long {
        val body = JSONObject()
        if (parentId == null) {
            body.put("parent_id", JSONObject.NULL)
        } else {
            body.put("parent_id", parentId)
        }
        body.put("name", name)
        if (takenAt != null) body.put("taken_at", takenAt)
        val reply = post("/api/files/file", body)
        if (reply.code != 200) serverError(reply, "Create")
        return JSONObject(reply.body).getJSONObject("entry").getLong("id")
    }

    /** POST /api/files/taken - a capture date learned from decrypted
     *  content the server cannot read. Fills a row that has none; best-
     *  effort by design (the date rides the row or it does not). */
    fun taken(id: Long, takenAt: String) {
        try {
            post("/api/files/taken", JSONObject().put("id", id).put("taken_at", takenAt))
        } catch (_: Throwable) {
            /* the timeline falls back to the modification date */
        }
    }

    /** POST /api/files/rename - phase two of a name-at-rest upload. */
    fun rename(id: Long, name: String) {
        val reply = post("/api/files/rename", JSONObject().put("id", id).put("name", name))
        if (reply.code != 200) serverError(reply, "Rename")
    }

    /** PUT /api/files/key - give a folder its key record (5.4). */
    fun putKey(id: Long, keyB64: String) {
        val reply = open(
            "/api/files/key", "PUT",
            JSONObject().put("id", id).put("key", keyB64).toString()
        ).let { read(it) }
        if (reply.code != 200) serverError(reply, "Key record")
    }

    /**
     * PUT /api/files/content?id= - the body is the FXE1 container when
     * `encKeyB64` is given (enc=1&key=, standard base64 like the web's
     * encodeURIComponent), the plaintext otherwise. Generous read
     * timeout: this is the upload itself. `dropHistory` is the
     * rotation's destructive half: old versions fall with the old key.
     */
    /** PUT /api/files/content with a body the *caller* writes - the seam
     *  both the streaming plain upload and the streaming encryption walk
     *  through (a 2 GB file must not need the RAM). `size >= 0` sends
     *  Content-Length; unknown means chunked. */
    fun putContentRaw(
        id: Long,
        encKeyB64: String?,
        dropHistory: Boolean = false,
        size: Long = -1L,
        decrypt: Boolean = false,
        writeBody: (java.io.OutputStream) -> Unit
    ): JSONObject {
        val path = buildString {
            append("/api/files/content?id=").append(id)
            if (encKeyB64 != null) {
                append("&enc=1&key=").append(URLEncoder.encode(encKeyB64, "UTF-8"))
            } else if (decrypt) {
                // The mirror of the migration: plaintext over ciphertext,
                // with the versions (their key lives on the row).
                append("&enc=0")
            }
            if (dropHistory) append("&history=drop")
        }
        // No timeout ceiling on the write: a 2 GB upload over a slow link
        // is not a hang.
        val conn = openRaw(path, "PUT", 0)
        conn.doOutput = true
        conn.setRequestProperty("Content-Type", "application/octet-stream")
        if (size >= 0) conn.setFixedLengthStreamingMode(size)
        else conn.setChunkedStreamingMode(64 * 1024)
        conn.outputStream.use(writeBody)
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val body = stream.use { it.readBytes().toString(Charsets.UTF_8) }
        if (code !in 200..299) serverError(Reply(code, body, null), "Upload")
        return JSONObject(body)
    }

    /** PUT /api/files/content - the body *streamed*. A plain upload has
     *  no reason to hold the file in memory (a clip is hundreds of MB
     *  and the server is the one with the disk), so it never does. */
    fun putContentStream(
        id: Long,
        input: java.io.InputStream,
        size: Long,
        encKeyB64: String?,
        dropHistory: Boolean = false
    ): JSONObject = putContentRaw(id, encKeyB64, dropHistory, size) { out ->
        input.use { it.copyTo(out, 64 * 1024) }
    }

    fun putContent(
        id: Long,
        bytes: ByteArray,
        encKeyB64: String?,
        dropHistory: Boolean = false
    ): JSONObject {
        val path = buildString {
            append("/api/files/content?id=").append(id)
            if (encKeyB64 != null) {
                append("&enc=1&key=").append(URLEncoder.encode(encKeyB64, "UTF-8"))
            }
            if (dropHistory) append("&history=drop")
        }
        val conn = openRaw(path, "PUT", 120_000)
        conn.doOutput = true
        conn.setRequestProperty("Content-Type", "application/octet-stream")
        conn.outputStream.use { it.write(bytes) }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
        conn.disconnect()
        if (code !in 200..299) {
            val msg = try {
                JSONObject(body).optString("error")
            } catch (e: Throwable) {
                ""
            }
            throw java.io.IOException(
                if (msg.isNotEmpty()) "Save: $msg" else "Save ($code)"
            )
        }
        // The save answer carries the entry (size, modified_at, and the
        // key record of a promotion) - the editor adopts it.
        return try {
            JSONObject(body)
        } catch (e: Throwable) {
            JSONObject()
        }
    }

    /**
     * Undo a row that was created but could not be written: delete it
     * and empty the trash entry - the web's discardCreated, best
     * effort, because the caller is already reporting the failure.
     */
    fun discard(id: Long) {
        try {
            post("/api/files/batch/delete", JSONObject().put("ids", JSONArray().put(id)))
        } catch (e: Throwable) {
            // already gone
        }
        try {
            post("/api/files/trash/purge", JSONObject().put("id", id))
        } catch (e: Throwable) {
            // already gone
        }
    }

    // ------------------------------------------------------------- trash (S5a)

    /** A trashed entry: the row itself plus the two dates that say
     *  when it arrived and when it goes for good. */
    data class Trashed(val row: Row, val deletedAt: String, val purgeAt: String)

    fun trashList(): List<Trashed> {
        val reply = get("/api/files/trash")
        if (reply.code != 200) serverError(reply, "Trash")
        val arr = JSONObject(reply.body).getJSONArray("entries")
        val out = ArrayList<Trashed>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            out.add(
                Trashed(
                    Row.from(o),
                    if (o.isNull("deleted_at")) "" else o.getString("deleted_at"),
                    if (o.isNull("purge_at")) "" else o.getString("purge_at")
                )
            )
        }
        return out
    }

    /** POST /api/files/trash/restore {id} - back to where it was. */
    fun restoreTrash(id: Long) {
        val reply = post("/api/files/trash/restore", JSONObject().put("id", id))
        if (reply.code != 200) serverError(reply, "Restore")
    }

    /** POST /api/files/trash/purge {id} - gone for good. */
    fun purgeTrash(id: Long) {
        val reply = post("/api/files/trash/purge", JSONObject().put("id", id))
        if (reply.code != 200) serverError(reply, "Purge")
    }

    /** POST /api/files/trash/empty - the web's "empty trash". */
    fun emptyTrash() {
        val reply = post("/api/files/trash/empty", JSONObject())
        if (reply.code != 200) serverError(reply, "Empty trash")
    }

    // ----------------------------------------------------------- versions (S5c)

    /** A kept version of a file: when it was made, how big, and whether
     *  its bytes are a container of its time (enc_version of THAT save). */
    data class Version(
        val id: Long,
        val size: Long,
        val encVersion: Int,
        val createdAt: String
    )

    /** GET /api/files/versions?id= - the web's version list. */
    fun versions(fileId: Long): List<Version> {
        val reply = get("/api/files/versions?id=$fileId")
        if (reply.code != 200) serverError(reply, "Versions")
        val arr = JSONObject(reply.body).getJSONArray("versions")
        val out = ArrayList<Version>(arr.length())
        for (i in 0 until arr.length()) {
            val v = arr.getJSONObject(i)
            out.add(
                Version(
                    v.getLong("id"),
                    v.optLong("size", 0),
                    v.optInt("enc_version", 0),
                    if (v.isNull("created_at")) "" else v.getString("created_at")
                )
            )
        }
        return out
    }

    /** GET /api/files/version/download?id=&vid= - one kept version's
     *  bytes (the container of its time for encrypted rows). */
    fun downloadVersion(fileId: Long, versionId: Long): ByteArray {
        val conn = open("/api/files/version/download?id=$fileId&vid=$versionId", "GET", null)
        val code = conn.responseCode
        if (code !in 200..299) {
            conn.disconnect()
            throw java.io.IOException("Version download failed ($code)")
        }
        val bytes = conn.inputStream.use { it.readBytes() }
        conn.disconnect()
        return bytes
    }

    /** POST /api/files/version/restore?id=&vid= - the version becomes
     *  the current file (history renumbers, the row is new). */
    fun restoreVersion(fileId: Long, versionId: Long) {
        val conn = open("/api/files/version/restore?id=$fileId&vid=$versionId", "POST", "{}")
        val reply = read(conn)
        if (reply.code != 200) serverError(reply, "Restore version")
    }

    /** DELETE /api/files/version?id=&vid= - drop one kept version. */
    fun deleteVersion(fileId: Long, versionId: Long) {
        val conn = openRaw("/api/files/version?id=$fileId&vid=$versionId", "DELETE", 15_000)
        val code = conn.responseCode
        if (code !in 200..299) {
            val stream = conn.errorStream
            val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
            conn.disconnect()
            val msg = try {
                JSONObject(body).optString("error")
            } catch (e: Throwable) {
                ""
            }
            throw java.io.IOException(
                if (msg.isNotEmpty()) "Delete version: $msg" else "Delete version ($code)"
            )
        }
        conn.inputStream.use { it.readBytes() }
        conn.disconnect()
    }

    // ------------------------------------------------------------ sharing (S4a)

    /** One account as the share dialog lists it (GET /api/users). */
    data class Target(val username: String, val displayName: String, val active: Boolean)

    fun users(): List<Target> {
        val reply = get("/api/users")
        if (reply.code != 200) serverError(reply, "Accounts")
        val arr = JSONArray(reply.body)
        val out = ArrayList<Target>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            out.add(
                Target(
                    o.getString("username"),
                    o.optString("display_name", ""),
                    o.optBoolean("is_active", true)
                )
            )
        }
        return out
    }

    /** The grantee's public key + fingerprint; null on404 - the account
     *  has no key row and can only receive plaintext shares. */
    data class PublicKey(val public: String, val fingerprint: String)

    fun publicKeyOf(username: String): PublicKey? {
        val reply = get("/api/keys/" + URLEncoder.encode(username, "UTF-8"))
        if (reply.code == 404) return null
        if (reply.code != 200) serverError(reply, "Public key")
        val key = JSONObject(reply.body).getJSONObject("key")
        return PublicKey(key.getString("public_key"), key.getString("fingerprint"))
    }

    /** One share I created (GET /api/shares/outgoing[?file_id=]). */    data class Outgoing(
        val id: Long,
        val fileId: Long,
        val username: String,
        val permissions: Int,
        val permissionNames: List<String>
    )

    fun outgoingShares(fileId: Long?): List<Outgoing> {
        val path = if (fileId == null) {
            "/api/shares/outgoing"
        } else {
            "/api/shares/outgoing?file_id=$fileId"
        }
        val reply = get(path)
        if (reply.code != 200) serverError(reply, "Outgoing shares")
        val arr = JSONObject(reply.body).getJSONArray("shares")
        val out = ArrayList<Outgoing>(arr.length())
        for (i in 0 until arr.length()) {
            val s = arr.getJSONObject(i)
            val names = ArrayList<String>()
            val pn = s.optJSONArray("permission_names")
            if (pn != null) {
                for (j in 0 until pn.length()) names.add(pn.getString(j))
            }
            out.add(
                Outgoing(
                    s.getLong("id"),
                    s.getLong("file_id"),
                    s.getString("username"),
                    s.optInt("permissions", 0),
                    names
                )
            )
        }
        return out
    }

    /** One item of a share batch: sealed envelope and N4 label when
     *  the row carries keys, omitted for plaintext. */
    data class ShareItem(val fileId: Long, val envelope: String?, val displayName: String?)

    /** POST /api/shares/batch - the web sends its whole selection in
     *  one request (a single item is an array of one); answers
     *  {ok: [], failed: [{id, name, error}]} (returned unparsed). */
    fun shareBatch(
        items: List<ShareItem>,
        username: String,
        permissions: Int
    ): JSONObject {
        val arr = JSONArray()
        for (it in items) {
            val item = JSONObject().put("file_id", it.fileId)
            if (it.envelope != null) item.put("envelope", it.envelope)
            if (it.displayName != null) item.put("display_name", it.displayName)
            arr.put(item)
        }
        val body = JSONObject()
            .put("items", arr)
            .put("username", username)
            .put("permissions", permissions)
        val reply = post("/api/shares/batch", body)
        if (reply.code != 200) serverError(reply, "Share")
        return JSONObject(reply.body)
    }

    /**
     * Copy or move rows to `dest` (null = my root): one item takes the
     * single routes ({id, dest_parent}), a selection the batch ones
     * ({ids, dest_parent}) - same semantics, the web uses both too.
     * Answers {ok, failed} for batches, {entry} for single moves.
     */
    fun transfer(copy: Boolean, ids: List<Long>, dest: Long?): JSONObject {
        require(ids.isNotEmpty()) { "nothing to transfer" }
        val single = ids.size == 1
        val path = when {
            single && copy -> "/api/files/copy"
            single -> "/api/files/move"
            copy -> "/api/files/batch/copy"
            else -> "/api/files/batch/move"
        }
        val body = JSONObject()
        if (single) body.put("id", ids[0]) else body.put("ids", JSONArray(ids))
        if (dest == null) body.put("dest_parent", JSONObject.NULL)
        else body.put("dest_parent", dest)
        val reply = post(path, body)
        if (reply.code != 200) serverError(reply, if (copy) "Copy" else "Move")
        return if (reply.body.isBlank()) JSONObject() else JSONObject(reply.body)
    }

    /** POST /api/files/batch/delete - the trash (S5 shows it; until
     *  then the web's trash holds what this sends). Answers {ok,
     *  failed} like the other batches. */
    fun trash(ids: List<Long>): JSONObject {
        val body = JSONObject().put("ids", JSONArray(ids))
        val reply = post("/api/files/batch/delete", body)
        if (reply.code != 200) serverError(reply, "Delete")
        return if (reply.body.isBlank()) JSONObject() else JSONObject(reply.body)
    }

    /** DELETE /api/shares/{id} - revoke one of my shares. */
    fun revokeShare(id: Long) {
        val conn = openRaw("/api/shares/$id", "DELETE", 15_000)
        val code = conn.responseCode
        if (code !in 200..299) {
            val stream = conn.errorStream
            val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
            conn.disconnect()
            val msg = try {
                JSONObject(body).optString("error")
            } catch (e: Throwable) {
                ""
            }
            throw java.io.IOException(
                if (msg.isNotEmpty()) "Revoke: $msg" else "Revoke ($code)"
            )
        }
        conn.inputStream.use { it.readBytes() }
        conn.disconnect()
    }

    /** PUT /api/shares/{id} - re-seal an envelope of mine to a fresh
     *  key (rotation: nobody's grant may go stale,5.5). */
    fun putShareEnvelope(id: Long, envelopeB64: String) {
        val reply = open(
            "/api/shares/$id", "PUT",
            JSONObject().put("envelope", envelopeB64).toString()
        ).let { read(it) }
        if (reply.code != 200) serverError(reply, "Re-seal")
    }

    /** GET /api/keys/me - the wrapped material, or null when the
     *  account has no encryption set up (404 is the normal answer). */
    fun keysOrNull(): String? {
        val reply = get("/api/keys/me")
        if (reply.code != 200) return null
        return JSONObject(reply.body).getJSONObject("keys").toString()
    }
}
