package de.frischux.fxcloud

import java.util.Base64
import org.json.JSONArray
import org.json.JSONObject

/**
 * The search index (concepts/search.md section 12): the client builds
 * it, seals it under a child of the account's root key, and the server
 * stores ciphertext it cannot read. The Kotlin twin of the web's
 * SearchIndex - same envelope, same budget, same freshness-by-stamp.
 */
object SearchIndex {
    /** The AAD the index borrows from the container format: it is not
     *  a row, so it takes a fixed id (0). */
    private const val INDEX_ID = 0L
    private const val TEXT_MAX = 1024L * 1024
    private const val BUDGET = 10L * 1024 * 1024
    private const val SNIPPET_PAD = 80

    /** One hit: the raw row (the listing's shape) plus which side
     *  matched and the context line. */
    data class Hit(val row: JSONObject, val match: String, val snippet: String?)

    private var plain: JSONObject? = null
    private var envelope: String? = null
    private var stamp: String = ""

    @Volatile
    private var building = false

    /** True when the build stopped at its text budget (the UI says so). */
    fun isPartial(): Boolean = plain?.optBoolean("partial") == true

    /** A usable index for this session: fetch it, build it when
     *  missing, rebuild in the background when the tree moved on (the
     *  current search answers from what is loaded). Any failure leaves
     *  the walk's answer alone - the index is a bonus. */
    fun ensure(
        c: ApiClient,
        rootKey: ByteArray,
        treeStamp: String?,
        decrypt: (Row, ByteArray) -> ByteArray
    ) {
        if (building) return
        if (plain == null) {
            building = true
            try {
                val got = try {
                    c.searchIndexGet()
                } catch (e: Throwable) {
                    null
                }
                if (got != null && got.env.isNotBlank()) {
                    envelope = got.env
                    stamp = got.stamp ?: ""
                    plain = JSONObject(String(open(got.env, rootKey), Charsets.UTF_8))
                } else {
                    rebuild(c, rootKey, decrypt, null)
                }
            } catch (e: Throwable) {
                // an index is a bonus; the walk already answered
            } finally {
                building = false
            }
            return
        }
        if (treeStamp != null && stamp < treeStamp) {
            // Stale: rebuild behind this search (it answers from the
            // loaded copy); the next query sees the fresh one.
            building = true
            Thread {
                try {
                    rebuild(c, rootKey, decrypt, envelope)
                } catch (e: Throwable) {
                    // a failed rebuild keeps the loaded copy answering
                } finally {
                    building = false
                }
            }.start()
        }
    }

    private fun rebuild(
        c: ApiClient,
        rootKey: ByteArray,
        decrypt: (Row, ByteArray) -> ByteArray,
        previous: String?
    ) {
        val built = build(c, decrypt)
        val env = seal(built, rootKey, previous)
        plain = built
        envelope = env
        try {
            val s = c.searchIndexPut(env)
            if (s != null) stamp = s
        } catch (e: Throwable) {
            // the local copy still answers this session; the server's
            // ceiling (413) or a network blip must not lose it
        }
    }

    /** The plaintext index: the whole readable tree plus the text of
     *  every text row within the budget. The server's own text flag
     *  decides which rows those are - one predicate, one truth. */
    private fun build(c: ApiClient, decrypt: (Row, ByteArray) -> ByteArray): JSONObject {
        val tree = c.searchTree()
        val rows = tree.optJSONArray("entries") ?: JSONArray()
        val out = JSONArray()
        val texts = JSONObject()
        var used = 0L
        var partial = false
        for (i in 0 until rows.length()) {
            val o = rows.getJSONObject(i)
            out.put(o)
            if (partial || !o.optBoolean("text") || o.optBoolean("is_dir")) continue
            val size = o.optLong("size")
            if (size > TEXT_MAX) continue
            if (used + size > BUDGET) {
                partial = true
                continue
            }
            try {
                val raw = c.download(o.optLong("id"))
                val text = if (o.optLong("enc_version") > 0) {
                    String(decrypt(Row.from(o), raw), Charsets.UTF_8)
                } else {
                    String(raw, Charsets.UTF_8)
                }
                texts.put(o.optLong("id").toString(), text)
                used += size
            } catch (e: Throwable) {
                // an unreadable file is not a build failure
            }
        }
        return JSONObject()
            .put("v", 1)
            .put("built_at", System.currentTimeMillis())
            .put("partial", partial)
            .put("rows", out)
            .put("texts", texts)
    }

    /** Match a query against the loaded index: the walk's semantics
     *  (case-insensitive, unanchored; regex in Java). The walk's Rust
     *  validation already passed; a Java-syntax surprise simply yields
     *  nothing here - the walk's answer stands. */
    fun match(q: String, regex: Boolean): List<Hit> {
        val index = plain ?: return emptyList()
        val rows = index.optJSONArray("rows") ?: return emptyList()
        val texts = index.optJSONObject("texts") ?: JSONObject()
        val nameHits = ArrayList<Hit>()
        val textHits = ArrayList<Hit>()
        var pattern: java.util.regex.Pattern? = null
        if (regex) {
            pattern = try {
                java.util.regex.Pattern.compile(
                    q,
                    java.util.regex.Pattern.CASE_INSENSITIVE or java.util.regex.Pattern.UNICODE_CASE
                )
            } catch (e: Throwable) {
                return emptyList()
            }
        }
        val lower = if (regex) "" else q.lowercase()
        for (i in 0 until rows.length()) {
            val row = rows.getJSONObject(i)
            val name = row.optString("name")
            val nameHit = if (pattern != null) {
                pattern.matcher(name).find()
            } else {
                name.lowercase().contains(lower)
            }
            if (nameHit) {
                nameHits.add(Hit(row, "name", null))
                continue
            }
            if (!row.optBoolean("text") || row.optBoolean("is_dir")) continue
            val hay = texts.optString(row.optLong("id").toString())
            if (hay.isEmpty()) continue
            if (pattern != null) {
                val m = pattern.matcher(hay)
                if (m.find()) {
                    textHits.add(Hit(row, "text", snippetAround(hay, m.start(), m.end())))
                }
            } else {
                val at = hay.lowercase().indexOf(lower)
                if (at >= 0) {
                    textHits.add(Hit(row, "text", snippetAround(hay, at, at + lower.length)))
                }
            }
        }
        nameHits.addAll(textHits)
        return nameHits
    }

    /** The match's context (the server's rule, ported): up to 80
     *  characters either side, never splitting a surrogate pair. */
    private fun snippetAround(text: String, start: Int, end: Int): String {
        fun clamp(i: Int): Int {
            var k = i.coerceIn(0, text.length)
            if (k in 1 until text.length && Character.isLowSurrogate(text[k])) k -= 1
            return k
        }
        val from = clamp(start - SNIPPET_PAD)
        val to = clamp(end + SNIPPET_PAD)
        return (if (from > 0) "..." else "") +
            text.substring(from, to) +
            (if (to < text.length) "..." else "")
    }

    /** Seal an index: a child key of the root (reused from the
     *  previous envelope when it unwraps - one key for all rebuilds),
     *  the FXE1 container, and a JSON envelope the server stores
     *  as-is. The base64 flavors match the web's byte for byte
     *  (standard for the record, URL-safe for the container). */
    private fun seal(index: JSONObject, rootKey: ByteArray, previous: String?): String {
        var key: ByteArray? = null
        if (previous != null) {
            try {
                val prev = JSONObject(previous)
                key = FxCore.unwrapChild(rootKey, INDEX_ID, prev.getString("rec"))
            } catch (e: Throwable) {
                key = null // a foreign or broken envelope: a fresh key
            }
        }
        val used = key ?: Chain.randomBytes(32)
        val plainBytes = index.toString().toByteArray(Charsets.UTF_8)
        val container = FxCore.encryptBytes(INDEX_ID, used, plainBytes)
        val rec = Base64.getEncoder().encodeToString(
            FxCore.wrapChild(rootKey, INDEX_ID, used)
        )
        return JSONObject()
            .put("v", 1)
            .put("rec", rec)
            .put("idx", Base64.getUrlEncoder().encodeToString(container))
            .toString()
    }

    private fun open(envelope: String, rootKey: ByteArray): ByteArray {
        val env = JSONObject(envelope)
        val key = FxCore.unwrapChild(rootKey, INDEX_ID, env.getString("rec"))
        val container = Base64.getUrlDecoder().decode(env.getString("idx"))
        return FxCore.decryptBytes(INDEX_ID, key, container)
    }
}
