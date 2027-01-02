package de.frischux.fxcloud

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.graphics.pdf.PdfRenderer
import android.media.ExifInterface
import android.media.MediaPlayer
import android.net.Uri
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.text.Html
import android.text.TextUtils
import android.text.method.LinkMovementMethod
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.ImageView
import android.widget.MediaController
import android.widget.PopupMenu
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import android.widget.VideoView
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Sort
import androidx.compose.material.icons.automirrored.filled.Undo
import androidx.compose.material.icons.automirrored.filled.ViewList
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Code
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.doOnNextLayout
import androidx.fragment.app.FragmentActivity
import java.io.ByteArrayInputStream
import java.io.File
import java.util.Locale
import kotlin.math.abs
import kotlinx.coroutines.delay
import org.json.JSONArray
import org.json.JSONObject

/** The three stops of S2: sign in, unlock (encrypted accounts), browse. */
private enum class Step { LOGIN, PASSPHRASE, FILES }

/** Pre-filled on the login form (changeable) - the instance this app
 *  was built for; any other fxcloud address works the same. */
private const val DEFAULT_SERVER = "https://fxcloud.frischux.de"

/** What a preview can show in v1 (S3b): image and text, nothing else. */
private enum class Kind { IMAGE, TEXT, PDF, HTML, VIDEO, AUDIO, OFFICE, OTHER }

/** What the plus-menu in the path bar creates (S5 parity; the
 *  group folder is the groups slice). */
private enum class CreateKind { FOLDER, FILE, GROUP_FOLDER, GROUP, GROUP_RENAME, ROW_RENAME }

/** The list's sort key (the Sort menu in the path bar). */
private enum class SortKey { NAME, SIZE, MODIFIED }

/** The extension tables of the web's PREVIEW_EXT, minus what the app
 *  cannot render in-process (video/audio say so instead; html has its
 *  own WebView). */
private val IMAGE_EXTS = setOf(
    "png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "apng", "avif"
)
private val HTML_EXTS = setOf("html", "htm")
private val VIDEO_EXTS = setOf("mp4", "m4v", "webm", "ogv", "mov", "mkv", "avi", "3gp")
private val AUDIO_EXTS = setOf("mp3", "m4a", "aac", "ogg", "oga", "wav", "flac", "opus", "amr")
private val OFFICE_EXTS = setOf("docx", "xlsx", "pptx", "doc", "xls", "ppt", "odt", "ods", "odp", "rtf")
private val TEXT_EXTS = setOf(
    "txt", "text", "md", "markdown", "csv", "tsv", "log", "json", "xml",
    "yml", "yaml", "toml", "ini", "cfg", "conf", "env", "sql", "rst",
    "tex", "diff", "patch", "rs", "js", "mjs", "cjs", "jsx", "ts", "tsx",
    "py", "rb", "go", "java", "c", "h", "cc", "cpp", "hpp", "cs", "php",
    "sh", "bash", "zsh", "pl", "lua", "swift", "kt", "kts", "scala", "r",
    "vue", "svelte", "css", "scss", "sass", "less", "svg"
)

/** A rendered preview (S3b): the row it belongs to (S4c rotates from
 *  the bar), decoded bitmap, text or PDF pages, held in memory - or a
 *  media path (video/audio play from a cache file: a player wants a
 *  path, and a clip is hundreds of MB). */
private class Preview(
    val row: Row,
    val kind: Kind,
    val bitmap: Bitmap? = null,
    val text: String? = null,
    val pages: List<Bitmap>? = null,
    val pdfTotal: Int = 0,
    val mediaPath: String? = null,
    /** False for a version stand: rotation acts on the current file. */
    val allowRotate: Boolean = true
)

/** One search result: the row as the listing knows it, plus the two
 *  keys the search adds - which side matched, and the context line. */
private class SearchHit(val row: Row, val match: String, val snippet: String?)

/** The office editor's session (concepts/office.md): the file name and
 *  the server's mint (target URL, token, embed flow). `encRow` is set
 *  for an encrypted row - the session ran on the hand-over source, so
 *  closing fetches the engine's save, re-encrypts and writes it back
 *  (section 16). */
private class Office(
    val name: String,
    val cfg: org.json.JSONObject,
    val encRow: Row?
)

/** The confirmations the share flow needs before anything is sealed
 *  (TOFU and the web's no-key warning - app.js confirmFingerprint). */
private sealed class ShareDialog {
    data class FirstUse(val user: String, val fp: String, val pub: String, val mask: Int) :
        ShareDialog()

    data class Changed(
        val user: String,
        val old: String,
        val fp: String,
        val pub: String,
        val mask: Int
    ) : ShareDialog()

    data class NoKey(val user: String, val mask: Int) : ShareDialog()
}

/** The AAD under which the ARK rides in a device blob (fxcrypto's
 *  AAD.deviceArk): a purpose tag, so this blob can never be mistaken
 *  for any other wrap. */
private val DEVICE_AAD = "fx1:device-ark:v1".toByteArray(Charsets.UTF_8)

/** The packed session layout (S2, ark tail since S4b): root(32) ||
 *  u32 pkcs8Len || pkcs8 || u32 arkLen || ark. */
private class SessionParts(val root: ByteArray, val pkcs8: ByteArray, val ark: ByteArray)

private fun unpackSession(packed: ByteArray): SessionParts {
    fun u32(at: Int): Int =
        ((packed[at].toInt() and 0xff) shl 24) or
            ((packed[at + 1].toInt() and 0xff) shl 16) or
            ((packed[at + 2].toInt() and 0xff) shl 8) or
            (packed[at + 3].toInt() and 0xff)
    require(packed.size >= 40) { "packed session is ${packed.size} bytes" }
    val pkcs8Len = u32(32)
    require(packed.size >= 40 + pkcs8Len) { "packed session truncated" }
    val arkLen = u32(36 + pkcs8Len)
    require(packed.size == 40 + pkcs8Len + arkLen) { "packed session layout" }
    return SessionParts(
        packed.copyOfRange(0, 32),
        packed.copyOfRange(36, 36 + pkcs8Len),
        packed.copyOfRange(40 + pkcs8Len, packed.size)
    )
}

/** A copy/move in flight: the rows, the mode, and the folder to come
 *  back to when it is done or cancelled. */
private class Transfer(val rows: List<Row>, val copy: Boolean, val from: Long?)

/**
 * S2: sign in against a live instance, unlock the account material, list
 * the tree with its breadcrumb and decrypt names-at-rest through JNI
 * (concepts/android.md A4-A6). The XML frame is the S1 shape that proved
 * itself on the device; the screens below the header are Compose (A2).
 */
// FragmentActivity, not ComponentActivity: androidx.biometric's
// prompt takes a FragmentActivity - which is one, so Compose, the
// activity-result APIs and the back dispatcher are unaffected.
class MainActivity : FragmentActivity() {

    private val prefs by lazy { getSharedPreferences("fxcloud", MODE_PRIVATE) }

    /** Set by login/restore; every call runs on the caller's thread. */
    @Volatile private var api: ApiClient? = null
    @Volatile private var keysJson: String? = null
    @Volatile private var myId: Long = -1

    /** The grantee half of every share AAD (N4) - from /api/me. */
    @Volatile private var myUsername: String = ""

    /** The account's auto-unlock switch (server-side, /api/me). */
    @Volatile private var autoUnlock: Boolean = false

    /** Fingerprint unlock (concepts/android.md): a biometric blob
     *  exists for this account - Compose reads it on the settings
     *  switch and the passphrase pane; written on the UI thread. */
    private var bioUnlock by mutableStateOf(false)

    /** The account administers (Me.is_admin): gates the user menu's
     *  "Manage groups" entry - the server gates the calls. */
    private var myIsAdmin by mutableStateOf(false)

    /**
     * Unlock output and the root key live in memory only - never in
     * prefs, never in a log (DECISION 7): losing them just means
     * unlocking again on the next start, like the browser's reload.
     */
    @Volatile private var packedSession: ByteArray? = null
    /** Mirrored into SyncKeys at every write: while this activity
     *  holds the unlock, the folder-sync worker can encrypt too (a
     *  cold process has nothing and skips - DECISION7 unchanged). */
    @Volatile private var rootKey: ByteArray? = null
        set(value) {
            field = value
            SyncKeys.rk = value
        }

    // Compose state, written on the UI thread only.
    private var step by mutableStateOf(Step.LOGIN)
    private var busy by mutableStateOf(false)
    private var notice by mutableStateOf<String?>(null)
    private var rows by mutableStateOf<List<Row>>(emptyList())
    private var crumbs by mutableStateOf<List<Crumb>>(emptyList())
    /** The folder's README.md as rendered HTML, the banner above the
     *  rows (Nextcloud style); null in every folder without one. */
    private var readmeBanner by mutableStateOf<String?>(null)
    private var parent by mutableStateOf<Long?>(null)
    /** The list's sort: folders first always (the server's rule),
     *  then the key - the direction flips the key only. */
    private var sortKey by mutableStateOf(SortKey.NAME)
    private var sortAsc by mutableStateOf(true)
    /** The view mode (list / grid / timeline) and the timeline's
     *  direction (default: newest first). */
    private var viewMode by mutableStateOf("list")
    private var timelineDesc by mutableStateOf(true)
    /** Tiles' decoded thumbnails: a small LRU keyed by the endpoint's
     *  identity (id:size), so a rewritten row misses naturally and the
     *  grid never keeps megabytes of decoded photos around. */
    /** Decrypt slots for the grid's thumbnails (see GridTile): the cap
     *  is the difference between a busy gallery and a queue that starves
     *  the previews. */
    private val thumbSlots = java.util.concurrent.Semaphore(3)
    private val thumbCache = object {
        private val map = LinkedHashMap<String, Bitmap>(32, 0.75f, true)

        @Synchronized
        fun get(key: String): Bitmap? = map[key]

        @Synchronized
        fun put(key: String, bmp: Bitmap) {
            map[key] = bmp
            while (map.size > 120) {
                val it = map.entries.iterator()
                if (it.hasNext()) {
                    it.next()
                    it.remove()
                } else break
            }
        }
    }

    /** Non-null replaces the whole list area with the S3b preview. */
    /** The open preview - and its load generation. Every write of
     *  null is a close (←, system back, or another overlay taking
     *  over), which invalidates in-flight loads: they must never
     *  resurrect a preview the user has already left, and a newer
     *  load must never be overwritten by an older one that lands
     *  late. */
    private val previewState = mutableStateOf<Preview?>(null)
    private var previewLoadSeq = 0
    private var previewLoads = 0
    private var preview: Preview?
        get() = previewState.value
        set(value) {
            if (value == null) previewLoadSeq++
            previewState.value = value
        }

    /** The S4c confirmation before a key rotation drops history. */
    private var rotateConfirm by mutableStateOf(false)

    /** The system picker for S3c: any files, read through the content
     *  resolver - the picker's URI needs no storage permission. A
     *  multi-selection is the queue's multi-file upload: same path,
     *  one URI after the other (a single one is a list of one). */
    private val pickFile =
        registerForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris ->
            if (!uris.isNullOrEmpty()) doUpload(uris)
        }

    /** The folder picker behind "Upload folder": the granted tree is
     *  walked right away, no persisted permission needed for that. */
    private val pickFolder =
        registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
            if (uri != null) doUploadTree(uri)
        }

    /** Save-to-device (the field report: files come in but cannot go
     *  out): the user picks the destination - ACTION_CREATE_DOCUMENT
     *  hands back a writable Uri, so no storage permission is needed at
     *  any API level. The row waiting for its destination travels in
     *  downloadRow until the picker answers. */
    private var downloadRow by mutableStateOf<Row?>(null)
    private val saveDocument =
        registerForActivityResult(ActivityResultContracts.CreateDocument("*/*")) { uri ->
            if (uri != null) finishDownload(uri)
        }

    /** The search (concepts/search.md): the field's text, the hits
     *  (null until a query ran) and the note (empty, truncated, or the
     *  failure). */
    private var searchOpen by mutableStateOf(false)
    private var searchQuery by mutableStateOf("")
    private var searchResults by mutableStateOf<List<SearchHit>?>(null)
    private var searchNote by mutableStateOf("")
    /** The regex mode (concepts/search.md section 7): explicit, like
     *  the web's pill - never a guess from the pattern's shape. */
    private var searchRegex by mutableStateOf(false)

    /** The decrypt confirmation (the mirror of the migration): null =
     *  no dialog; otherwise the rows waiting for the yes. */
    private var decryptConfirm by mutableStateOf<List<Row>?>(null)

    /** Folders whose listing showed encrypted rows - the menu needs to
     *  know before offering the subtree's way back. */
    private val folderHasEnc = mutableSetOf<Long>()

    /** The source picker behind "Add folder pair" (folder sync): the
     *  grant is taken persistently (the rule must read the tree again
     *  tomorrow, from a worker too), then the target pick follows in
     *  the file list. */
    private val pickSyncSource =
        registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
            if (uri != null) {
                try {
                    contentResolver.takePersistableUriPermission(
                        uri, Intent.FLAG_GRANT_READ_URI_PERMISSION
                    )
                } catch (e: Throwable) {
                    // a provider without persistable grants still works
                    // for this session's runs
                }
                syncDraftTree = uri.toString()
                syncDraftName = try {
                    queryName(uri) ?: "Folder"
                } catch (e: Throwable) {
                    "Folder"
                }
                syncPickingTarget = true
                syncOpen = false
            }
        }

    // ------------------------------------------------------------ sharing (S4a)

    /** Non-null replaces the list area with the share screen (one row
     *  or a selection). */
    private var shareFor by mutableStateOf<List<Row>?>(null)
    private var shareTargets by mutableStateOf<List<ApiClient.Target>>(emptyList())
    private var shareOutgoing by mutableStateOf<List<ApiClient.Outgoing>>(emptyList())
    private var shareTarget by mutableStateOf<String?>(null)
    private var shareKey by mutableStateOf<ApiClient.PublicKey?>(null)
    private var sharePerms by mutableStateOf(setOf(1, 2, 4, 8, 16))
    private var shareDialog by mutableStateOf<ShareDialog?>(null)
    /** The share screen's public-link section (public_links.md):
     *  mint once - the URL exists in the clear only in that one
     *  response - list, revoke. Reading a link stays web-side in v1. */
    private var publicLinks by mutableStateOf(emptyList<ApiClient.PublicLink>())
    private var publicUrl by mutableStateOf<String?>(null)
    private var publicPreset by mutableStateOf(1L)
    private var publicExpiry by mutableStateOf("rolling:30")
    private var publicLabel by mutableStateOf("")
    private var publicPassword by mutableStateOf("")

    /** The permission checkboxes of the web's share dialog, in order. */
    private val permOptions = listOf(
        1 to "Read", 2 to "Write", 4 to "Create", 8 to "Delete", 16 to "Share"
    )

    // ------------------------------------------------- row actions (S5 early)

    /** The row whose ⋮ menu is open. */
    private var rowMenu by mutableStateOf<Row?>(null)

    /** Long-press multi-select: the ids selected in the listing. */
    private var selection by mutableStateOf<Set<Long>>(emptySet())

    /** Rows waiting for the trash confirmation. */
    private var deleteConfirm by mutableStateOf<List<Row>?>(null)

    /** Non-null: the listing is picking a destination for these rows. */
    private var transfer by mutableStateOf<Transfer?>(null)

    private fun selectedRows(): List<Row> = rows.filter { it.id in selection }

    private fun toggleSelect(id: Long) {
        selection = if (id in selection) selection - id else selection + id
    }

    // -------------------------------------------------------------- trash (S5a)

    /** Non-null: the trash overlay is up. */
    private var trashOpen by mutableStateOf(false)
    private var trashItems by mutableStateOf<List<ApiClient.Trashed>>(emptyList())
    private var purgeConfirm by mutableStateOf<ApiClient.Trashed?>(null)
    private var emptyConfirm by mutableStateOf(false)

    /** The help overlay: the server's guide in a script-less WebView
     *  (the page ships without scripts, ui.rs), with its own back
     *  stack under the shared one. */
    private var helpOpen by mutableStateOf(false)
    private var helpUrl by mutableStateOf("")
    private var helpWeb by mutableStateOf<WebView?>(null)

    // --------------------------------------------------------- settings (S5b)

    /** Non-null: the settings overlay is up. */
    private var settingsOpen by mutableStateOf(false)

    /** Non-null: the versions overlay of that file is up. */
    private var versionsOpen by mutableStateOf(false)
    private var versionsFor by mutableStateOf<Row?>(null)
    private var versionItems by mutableStateOf<List<ApiClient.Version>>(emptyList())
    private var deleteVersionConfirm by mutableStateOf<ApiClient.Version?>(null)

    /** Non-null: the text/markdown editor overlay of that file is up. */
    private var editorRow by mutableStateOf<Row?>(null)
    /** The office editor's live session (null = no editor open). */
    private var office by mutableStateOf<Office?>(null)
    private var editorText by mutableStateOf(TextFieldValue(""))
    private var editorBaseline by mutableStateOf("")
    private var editorMd by mutableStateOf(false)
    private var editorMdPane by mutableStateOf(false)
    private var editorStatus by mutableStateOf<String?>(null)
    private var editorStatusError by mutableStateOf(false)
    /** What the next save must do: reuse the row's key, promote a
     *  plaintext row under a keyed folder, or write plaintext. */
    private var editorEncrypted by mutableStateOf(false)
    private var editorEncKey by mutableStateOf<String?>(null)
    private var editorCloseConfirm by mutableStateOf(false)

    /** "system", "light" or "dark" - what the server knows, applied
     *  over the system default (the web's theme section). */
    private var themeMode by mutableStateOf("system")
    /** The in-app language ("" = follow the system). attachBaseContext
     *  reads the same pref, so a change takes effect with recreate(). */
    private var langPref by mutableStateOf("")

    /** Encrypt uploads (field report: an encrypted folder slipped into
     *  a plaintext instance with no way to see or stop it). The default
     *  keeps today's behaviour - sealed whenever the vault holds a key
     *  - and the state shows itself in the menu, the share screen and
     *  the header (subtle, not invisible). */
    private var encryptUploads by mutableStateOf(true)

    /** Dot-entries hidden by default - the web's rule (its
     *  `fxcloud.showHidden`), a display preference in prefs. */
    private var showHidden by mutableStateOf(false)

    /** The account's display name and the field buffer for the form. */
    private var myDisplayName by mutableStateOf("")
    private var settingsName by mutableStateOf("")

    /** Non-null: the create-name dialog (folder or file). */
    private var createDialog by mutableStateOf<CreateKind?>(null)
    private var createName by mutableStateOf("")
    /** The group a GROUP_RENAME dialog acts on, and the new group's
     *  quota in MiB (the dialog's second field). */
    private var createTargetId by mutableStateOf<Long?>(null)
    private var createQuotaMib by mutableStateOf("1024")
    /** The group for the group-folder bootstrap (the picker's pick). */
    private var createGroupTarget by mutableStateOf<Long?>(null)
    /** My groups for that picker (GET /api/groups). */
    private var myGroups by mutableStateOf(emptyList<ApiClient.MyGroup>())

    /** The admin groups overlay (Manage groups - is_admin only). */
    private var groupsOpen by mutableStateOf(false)
    private var groupItems by mutableStateOf<List<ApiClient.GroupInfo>>(emptyList())
    /** The member picker's accounts (admin list, self included - a
     *  manager may add themselves as a member too). */
    private var groupUsers by mutableStateOf(emptyList<ApiClient.UserRow>())
    private var deleteGroupConfirm by mutableStateOf<ApiClient.GroupInfo?>(null)

    // ------------------------------------------------- folder sync (spec)

    /** The folder-sync screen: rules, verdicts, and the run state -
     *  the screen is the status truth (last run, live line, errors). */
    private var syncOpen by mutableStateOf(false)
    private var syncRules by mutableStateOf(emptyList<SyncRule>())
    private var syncRunningId by mutableStateOf<Long?>(null)
    private var syncLine by mutableStateOf<String?>(null)
    /** The picked source waiting for its target: the destination pick
     *  runs in the file list, exactly like the move/copy flow's. */
    private var syncDraftTree by mutableStateOf<String?>(null)
    private var syncDraftName by mutableStateOf("")
    private var syncPickingTarget by mutableStateOf(false)
    /** The share sheet's queue: shared streams wait here until the
     *  folder on screen is the one to upload into. */
    private var pendingShare by mutableStateOf<List<Uri>>(emptyList())
    /** One silent catch-up per session (the spec's "on app open"). */
    private var syncCatchUpDone = false
    /** Non-null opens the details dialog: the last run's failed files
     *  with their reasons (only set when there were any). */
    private var syncDetails by mutableStateOf<String?>(null)
    /** The About dialog and the server's version line (the app's own
     *  version comes from PackageManager). */
    private var aboutOpen by mutableStateOf(false)
    /** The tester's channel: the dialog and its note/checklist state. */
    private var feedbackOpen by mutableStateOf(false)
    private var feedbackText by mutableStateOf("")
    private var feedbackTried by mutableStateOf(setOf<String>())
    private var feedbackStatus by mutableStateOf("")
    private var aboutServer by mutableStateOf<String?>(null)

    /** Folder ids visited since the root - what the system back button
     *  walks out of (UI thread only). */
    private val history = ArrayList<Long?>()

    /** The in-app language override: an empty code means "follow the
     *  system" - the same rule the login banner asks the server with
     *  (Locale.getDefault() follows this choice after the wrap). The
     *  change only becomes real through attachBaseContext, hence the
     *  recreate: every string and the banner's ?lang= follow it. */
    private fun applyLangPref(code: String) {
        prefs.edit().putString("lang", code).apply()
        langPref = code
        recreate()
    }

    override fun attachBaseContext(newBase: Context) {
        var base = newBase
        val code = newBase.getSharedPreferences("fxcloud", MODE_PRIVATE)
            .getString("lang", "") ?: ""
        if (code.isNotEmpty()) {
            val locale = Locale.forLanguageTag(code)
            Locale.setDefault(locale)
            val cfg = Configuration(base.resources.configuration)
            cfg.setLocale(locale)
            cfg.setLayoutDirection(locale)
            base = base.createConfigurationContext(cfg)
        }
        super.attachBaseContext(base)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // No enableEdgeToEdge(): Play's deprecation notice names the
        // four EdgeToEdgeApi* classes behind it (setStatusBarColor,
        // setNavigationBarColor, SHORT_EDGES cutout mode) as the start
        // places, and no activity release removes them - the call
        // itself is what the store blocks on. Android 15 enforces
        // edge-to-edge for targetSdk 35 anyway, so the look there is
        // unchanged; the XML root's fitsSystemWindows does the inset
        // work Play's first notice asks for, and older versions keep
        // the classic layout that rendered on the device from the
        // first build.
        // The in-app language: applied here (after attachBaseContext
        // made the resources follow it) so the switcher can show the
        // current choice.
        langPref = prefs.getString("lang", "") ?: ""
        // The theme too: a recreate() (the language change) resets this
        // state to "system", and the async load afterwards flashed light
        // over a dark pref (field report: "in dark mode, changing the
        // language falls back to light"). The pref is local and instant,
        // so the first frame is already right.
        themeMode = prefs.getString("thememode", null) ?: themeMode
        applyBarIcons(isDarkNow())
        encryptUploads = prefs.getBoolean("encrypt_uploads", true)
        // Back walks the tree instead of closing the app: up one level,
        // at the passphrase back to the sign-in, at the root out.
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = goBack()
        })
        showHidden = prefs.getBoolean("showhidden", false)
        // The old boolean pref maps onto the three-way view mode.
        viewMode = prefs.getString("viewmode_str", null)
            ?: if (prefs.getBoolean("viewmode", false)) "grid" else "list"
        timelineDesc = prefs.getBoolean("timedir", true)
        try {
            setContentView(R.layout.activity_main)
            // The header mirrors the web's topbar: the trash as a
            // one-tap icon, the rest behind the account name.
            findViewById<ImageView>(R.id.headerTrash).setOnClickListener { openTrash() }
            // The lock is the state it draws: one tap flips the
            // uploads' seal - the same saveEncryptUploads path the
            // settings row takes, so both stay in step (field report:
            // the lock answered nothing while the trash beside it did).
            findViewById<ImageView>(R.id.headerLock).setOnClickListener {
                saveEncryptUploads(!encryptUploads)
            }
            findViewById<TextView>(R.id.headerUser).setOnClickListener { showUserMenu(it) }
            // The lock reads its state after the view exists (the
            // earlier call in onCreate runs before setContentView).
            applyLockIndicator()
            findViewById<ComposeView>(R.id.compose).setContent { AppUi() }
            restoreSession()
            // Folder sync: the periodic catch-up, enqueued once (KEEP)
            // - a worker without a session or key skips and says so.
            FolderSyncWorker.enqueue(this)
            // The share sheet may have opened us (ACTION_SEND): its
            // streams become the upload queue.
            handleShareIntent(intent)
        } catch (t: Throwable) {
            // The S1 escape hatch, kept: if even the frame fails, say so
            // where it cannot be missed.
            val msg = "fxcloud S2 failed to start: $t"
            Toast.makeText(this, msg, Toast.LENGTH_LONG).show()
        }
    }

    // ---------------------------------------------------------------- session

    /** Sharing into an already-open app lands here (singleTop) instead
     *  of starting a second copy of it. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleShareIntent(intent)
    }

    /** The share sheet's half (ACTION_SEND / _MULTIPLE): the shared
     *  streams arrive as URIs - the same shape the file picker hands to
     *  `doUpload` - and wait in the queue until the folder on screen is
     *  the one to upload into. */
    private fun handleShareIntent(intent: Intent?) {
        if (intent == null) return
        val action = intent.action ?: return
        if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) return
        val uris = arrayListOf<Uri>()
        @Suppress("DEPRECATION")
        if (action == Intent.ACTION_SEND_MULTIPLE) {
            intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.addAll(it) }
        } else {
            intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.add(it) }
        }
        if (uris.isEmpty()) {
            val clip = intent.clipData
            if (clip != null) {
                for (i in 0 until clip.itemCount) {
                    clip.getItemAt(i).uri?.let { uris.add(it) }
                }
            }
        }
        if (uris.isNotEmpty()) {
            pendingShare = uris
        }
    }

    /** A stored session resumes silently: no passphrase, no login form. */
    private fun restoreSession() {
        val base = prefs.getString("base", "") ?: ""
        val token = prefs.getString("session", null)
        if (base.isEmpty() || token == null) {
            step = Step.LOGIN
            return
        }
        busy = true
        Thread {
            try {
                val c = ApiClient(base).withSession(token)
                val me = c.me() // throws when the session is gone
                val keys = c.keysOrNull()
                // Auto-unlock (S4b): the server flag is the truth - off
                // deletes the stored blob, on lets it open the session
                // without a prompt; anything stale or tampered falls
                // back to the pane (the web's adoptDeviceUnlock).
                var adopted: ByteArray? = null
                if (keys != null && prefs.contains("device.${me.id}")) {
                    if (!me.autoUnlock) {
                        prefs.edit().remove("device.${me.id}").apply()
                    } else {
                        adopted = tryAdoptDevice(c, keys, me.id)
                    }
                }
                runOnUiThread {
                    api = c
                    myId = me.id
                    myUsername = me.username
                    autoUnlock = me.autoUnlock
                    bioUnlock = prefs.getString("biodevice.${me.id}", null) != null
                    themeMode = prefs.getString("thememode", null) ?: me.theme.ifEmpty { "system" }
                    myDisplayName = me.displayName
                    myIsAdmin = me.isAdmin
                    settingsName = me.displayName
                    keysJson = keys
                    busy = false
                    when {
                        adopted != null -> {
                            packedSession = adopted
                            rootKey = unpackSession(adopted).root
                            step = Step.FILES
                            loadTree()
                        }
                        // Memory-only material: unlock again, exactly like
                        // the browser does after a reload.
                        keys != null -> step = Step.PASSPHRASE
                        else -> {
                            step = Step.FILES
                            loadTree()
                        }
                    }
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    step = Step.LOGIN
                    notice = e.message
                }
            }
        }.start()
    }

    private fun doLogin(server: String, user: String, password: String) {
        busy = true
        notice = null
        Thread {
            try {
                val c = ApiClient(server)
                val reply = c.login(user, password)
                if (reply.code != 200) throw RuntimeException(serverReason(reply, "Sign-in failed"))
                finishLogin(c, server, user, password)
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = e.message ?: "Sign-in failed"
                }
            }
        }.start()
    }

    /** Sign up from the login page (the web's register tab): an active
     *  account comes back with its session cookie, a pending one with
     * 202 and no cookie - which then simply says so. */
    /** The server's own reason for a refusal (a rate limit carries
     *  its retry clock in there); the status code as the fallback. */
    private fun serverReason(reply: ApiClient.Reply, fallback: String): String {
        val msg = try {
            JSONObject(reply.body).optString("error")
        } catch (e: Throwable) {
            ""
        }
        return if (msg.isNotEmpty()) msg else "$fallback (${reply.code})"
    }

    private fun doRegister(server: String, user: String, password: String, displayName: String) {
        busy = true
        notice = null
        Thread {
            try {
                val c = ApiClient(server)
                val reply = c.register(user, password, displayName.ifBlank { null })
                if (reply.code == 202) {
                    runOnUiThread {
                        busy = false
                        notice = getString(R.string.account_created_an_administrator_has_to_activate_it_before_y)
                    }
                    return@Thread
                }
                if (reply.code != 200) throw RuntimeException(serverReason(reply, "Sign-up failed"))
                finishLogin(c, server, user, password)
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = e.message ?: "Sign-up failed"
                }
            }
        }.start()
    }

    /** Everything after a session exists: persist it, learn who I am,
     *  then device-blob, passphrase pane or list - the same three-way
     *  the restore path takes (the web adopts the device blob after a
     *  fresh login too). */
    private fun finishLogin(c: ApiClient, server: String, user: String, password: String) {
        prefs.edit()
            .putString("base", ApiClient.normalizeBaseUrl(server))
            .putString("user", user)
            .putString("session", c.sessionCookie)
            .apply()
        val me = c.me()
        val keys = c.keysOrNull()
        var adopted: ByteArray? = null
        if (keys != null && prefs.contains("device.${me.id}")) {
            if (!me.autoUnlock) {
                prefs.edit().remove("device.${me.id}").apply()
            } else {
                adopted = tryAdoptDevice(c, keys, me.id)
            }
        }
        runOnUiThread {
            api = c
            myId = me.id
            myUsername = me.username
            autoUnlock = me.autoUnlock
            bioUnlock = prefs.getString("biodevice.${me.id}", null) != null
            themeMode = prefs.getString("thememode", null) ?: me.theme.ifEmpty { "system" }
            myDisplayName = me.displayName
            myIsAdmin = me.isAdmin
            settingsName = me.displayName
            keysJson = keys
            busy = false
            history.clear()
            when {
                adopted != null -> {
                    packedSession = adopted
                    rootKey = unpackSession(adopted).root
                    step = Step.FILES
                    loadTree()
                }
                keys == null -> {
                    step = Step.FILES
                    loadTree()
                }
                // One event (DECISION 3): the password that just signed
                // in unlocks right away; a separate storage secret fails
                // here and lands on the pane - the fallback, not an error.
                else -> unlockWith(password, false) { step = Step.PASSPHRASE }
            }
        }
    }

    private fun doUnlock(password: String) = unlockWith(password, false) { msg ->
        notice = msg ?: "Unlock failed"
    }

    /** The recovery-key pane's way in (S3d): the32-byte key as hex. */
    private fun doRecovery(key: String) = unlockWith(key, true) { msg ->
        notice = msg ?: "Recovery failed"
    }

    /**
     * Argon2id and the ARK chain run in Rust (S2a); a wrong secret
     * throws with the unified unwrap message. `onFail` decides where a
     * failure lands - the passphrase screen after a fresh sign-in (the
     * web's handoff failing is "the pane is the fallback, not an
     * error"), the same screen with a message when typed there.
     */
    private fun unlockWith(secret: String, recovery: Boolean, onFail: (String?) -> Unit) {
        val material = keysJson ?: return
        busy = true
        notice = null
        Thread {
            try {
                val packed = if (recovery) {
                    FxCore.unlockWithRecovery(material, secret)
                } else {
                    FxCore.unlock(material, secret)
                }
                val parts = unpackSession(packed)
                // The private half rides along in the packed session
                // (S2's promise): open every share envelope now (5.5),
                // before the first listing needs them.
                if (myUsername.isNotEmpty()) {
                    api?.let { c -> Chain.openShares(c, myUsername, parts.pkcs8) }
                }
                // Auto-unlock (S4b): while the server's switch is on,
                // keep a device blob like the web keeps one in
                // localStorage - best effort, like the web's.
                if (autoUnlock && parts.ark.isNotEmpty()) {
                    storeDeviceBlob(parts.ark)
                }
                runOnUiThread {
                    packedSession = packed
                    rootKey = parts.root
                    busy = false
                    step = Step.FILES
                    loadTree()
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    onFail(e.message)
                }
            }
        }.start()
    }

    private fun logout() {
        prefs.edit().remove("session").apply()
        Chain.clear()
        packedSession = null
        bioUnlock = false
        rootKey = null
        api = null
        keysJson = null
        rows = emptyList()
        crumbs = emptyList()
        parent = null
        history.clear()
        preview = null
        rotateConfirm = false
        shareFor = null
        shareDialog = null
        shareTargets = emptyList()
        shareOutgoing = emptyList()
        shareTarget = null
        shareKey = null
        rowMenu = null
        selection = emptySet()
        deleteConfirm = null
        createDialog = null
        transfer = null
        trashOpen = false
        trashItems = emptyList()
        purgeConfirm = null
        emptyConfirm = false
        settingsOpen = false
        helpOpen = false
        helpUrl = ""
        helpWeb = null
        groupsOpen = false
        groupItems = emptyList()
        deleteGroupConfirm = null
        myIsAdmin = false
        versionsOpen = false
        versionsFor = null
        versionItems = emptyList()
        deleteVersionConfirm = null
        editorRow = null
        editorText = TextFieldValue("")
        editorBaseline = ""
        editorStatus = null
        editorStatusError = false
        editorCloseConfirm = false
        editorMd = false
        editorMdPane = false
        editorEncrypted = false
        editorEncKey = null
        notice = null
        step = Step.LOGIN
    }

    // ---------------------------------------------------------------- listing

    /** The comparator behind every listing order: folders first, then
     *  the chosen key; the direction flips the key only, never the
     *  folder bias (a descending name sort still keeps dirs on top). */
    private fun rowComparator(): Comparator<Row> {
        val dirsFirst = Comparator<Row> { a, b ->
            (if (a.isDir) 0 else 1) - (if (b.isDir) 0 else 1)
        }
        val byKey: Comparator<Row> = when (sortKey) {
            SortKey.NAME -> compareBy { it.name.lowercase() }
            SortKey.SIZE -> compareBy { it.size }
            SortKey.MODIFIED -> compareBy { it.modifiedAt ?: "" }
        }
        return dirsFirst.then(if (sortAsc) byKey else byKey.reversed())
    }

    /** Re-sort the rows already on screen (the Sort menu's action -
     *  no refetch, and the gallery follows the same order). */
    private fun resort() {
        rows = rows.sortedWith(rowComparator())
    }

    private fun loadTree() {
        val c = api ?: return
        val target = parent
        busy = true
        notice = null
        readmeBanner = null
        Thread {
            try {
                val path = if (target == null) "/api/files" else "/api/files?parent=$target"
                val reply = c.get(path)
                if (reply.code != 200) throw RuntimeException("Listing failed (${reply.code})")
                val arr = JSONObject(reply.body).getJSONArray("entries")
                val parsed = ArrayList<Row>(arr.length())
                for (i in 0 until arr.length()) parsed.add(Row.from(arr.getJSONObject(i)))

                // Names at rest (N2): open what the chain can, keep a
                // placeholder for anything else - a listing never fails
                // because one name is a mount's envelope.
                val rk = rootKey
                if (rk != null) {
                    for (i in parsed.indices) {
                        parsed[i] = parsed[i].copy(name = Chain.decryptName(c, rk, parsed[i]))
                    }
                }
                // The server orders rows by blob under a flag (S3 names-
                // rest); restore the human order here - folders first,
                // then whatever the Sort menu currently says.
                parsed.sortWith(rowComparator())
                // The menu needs to know which folders hold encrypted
                // rows before it offers the subtree's way back.
                if (target != null && parsed.any { it.encVersion > 0 }) {
                    folderHasEnc.add(target)
                }

                val crumbArr: JSONArray = if (target == null) {
                    JSONArray().put(
                        JSONObject().put("id", JSONObject.NULL).put("name", "Home").put("name_enc", 0)
                    )
                } else {
                    val br = c.get("/api/files/breadcrumb?id=$target")
                    if (br.code != 200) throw RuntimeException("Breadcrumb failed (${br.code})")
                    JSONObject(br.body).getJSONArray("breadcrumbs")
                }
                val crumbList = Chain.decryptCrumbs(c, rk, crumbArr)

                runOnUiThread {
                    rows = parsed
                    crumbs = crumbList
                    busy = false
                }

                // The folder's README.md rides on top of the rows
                // (Nextcloud style): the preview's own download and
                // decrypt path, off the critical path - an unreadable
                // README shows no banner (never a notice), and a fast
                // exit from the folder drops the result.
                val readme = parsed.firstOrNull {
                    !it.isDir &&
                        it.name.equals("README.md", ignoreCase = true) &&
                        it.size in 1..1_000_000L
                }
                if (readme != null) {
                    try {
                        val raw = c.download(readme.id)
                        val bytes =
                            if (readme.encVersion > 0) decryptBody(c, readme, raw)
                            else raw
                        if (bytes.isNotEmpty() && bytes.size <= 1_000_000) {
                            val html = Markdown.toHtml(String(bytes, Charsets.UTF_8))
                            runOnUiThread {
                                if (parent == target) readmeBanner = html
                            }
                        }
                    } catch (e: Throwable) {
                        // optional decoration: no banner, no error
                    }
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = e.message
                }
            }
        }.start()
    }

    private fun openFolder(id: Long?) {
        history.add(parent)
        parent = id
        loadTree()
    }

    /** System back: up one directory (history, like the browser's),
     *  back to sign-in from the passphrase, out of the app at the root. */
    private fun goBack() {
        when {
            // Dialogs first (they usually eat the press themselves),
            // then the overlays, an active selection or a destination
            // pick - and only then the tree walks up.
            purgeConfirm != null -> purgeConfirm = null
            emptyConfirm -> emptyConfirm = false
            deleteConfirm != null -> deleteConfirm = null
            decryptConfirm != null -> decryptConfirm = null
            deleteVersionConfirm != null -> deleteVersionConfirm = null
            editorCloseConfirm -> editorCloseConfirm = false
            rowMenu != null -> rowMenu = null
            createDialog != null -> createDialog = null
            syncPickingTarget -> cancelSyncTargetPick()
            trashOpen -> closeTrash()
            helpOpen -> leaveHelp()
            settingsOpen -> closeSettings()
            syncOpen -> closeSync()
            shareFor != null -> {
                shareFor = null
                shareDialog = null
                notice = null
            }
            feedbackOpen -> feedbackOpen = false
            office != null -> closeOffice()
            pendingShare.isNotEmpty() -> pendingShare = emptyList()
            preview != null -> {
                preview = null
                rotateConfirm = false
            }
            // The editor guards its own text; below it, a version's
            // preview still returns to the list it came from.
            editorRow != null -> requestEditorClose()
            versionsOpen -> closeVersions()
            searchOpen -> closeSearch()
            selection.isNotEmpty() -> selection = emptySet()
            transfer != null -> cancelTransfer()
            step == Step.FILES && history.isNotEmpty() -> {
                parent = history.removeAt(history.size - 1)
                loadTree()
            }
            step == Step.PASSPHRASE -> {
                notice = null
                step = Step.LOGIN
            }
            else -> finish()
        }
    }

    private fun onRow(row: Row) {
        // A tap while selecting toggles; while picking a destination it
        // only descends into folders - no preview, no share mid-flow.
        if (selection.isNotEmpty()) {
            toggleSelect(row.id)
            return
        }
        if (transfer != null) {
            if (row.isDir) openFolder(row.id)
            return
        }
        if (row.isDir) {
            openFolder(row.id)
        } else {
            loadPreview(row)
        }
    }

    // ------------------------------------------------------------- preview (S3b)

    /** The web's previewKind in kind: extension first, sniffed mime second. */
    private fun previewKind(name: String, mime: String?): Kind {
        val ext = name.substringAfterLast('.', "").lowercase()
        if (ext in IMAGE_EXTS) return Kind.IMAGE
        if (ext == "pdf") return Kind.PDF
        if (ext in HTML_EXTS) return Kind.HTML
        if (ext in VIDEO_EXTS) return Kind.VIDEO
        if (ext in AUDIO_EXTS) return Kind.AUDIO
        if (ext in OFFICE_EXTS) return Kind.OFFICE
        if (ext in TEXT_EXTS) return Kind.TEXT
        // text/html is a page, not source: the mime catch-all below
        // would read it as text (the web's previewKind splits them).
        if (mime == "text/html") return Kind.HTML
        if (mime?.startsWith("video/") == true) return Kind.VIDEO
        if (mime?.startsWith("audio/") == true) return Kind.AUDIO
        if (mime?.startsWith("text/") == true) return Kind.TEXT
        if (mime?.startsWith("image/") == true) return Kind.IMAGE
        return Kind.OTHER
    }

    /**
     * Download, unwrap the content key, decrypt, render - the S3b flow.
     * Kinds the app cannot render never touch the network; every
     * failure lands as a notice, never as a crash.
     */
    /** The plaintext behind a row's bytes: the content key unwrapped
     *  under the parent's (the S3b walk). Throws notice-friendly
     *  errors when locked or when the row carries no key record. */
    private fun decryptBody(c: ApiClient, row: Row, raw: ByteArray): ByteArray {
        val rk = rootKey ?: throw RuntimeException("Locked - unlock first")
        val encKey = row.encKey ?: throw RuntimeException("This row carries no key record")
        val parentKey = Chain.keyFor(c, rk, row.parentId)
        val contentKey = FxCore.unwrapChild(parentKey, row.id, encKey)
        return FxCore.decryptBytes(row.id, contentKey, raw)
    }

    /** Media plays from a cache file: a player wants a path, and a clip
     *  is hundreds of MB - an unencrypted row streams straight to disk
     *  (no memory, no cap), an encrypted one decrypts first like every
     *  other kind. Reopened files cost nothing. */
    private fun mediaFile(
        c: ApiClient,
        row: Row,
        versionId: Long?,
        versionEnc: Int
    ): String {
        val file = java.io.File(
            cacheDir,
            "media-" + if (versionId != null) "${row.id}-$versionId" else "${row.id}-${row.size}"
        )
        if (!file.exists() || file.length() == 0L) {
            val encrypted =
                if (versionId != null) versionEnc > 0 else row.encVersion > 0
            if (!encrypted && versionId == null) {
                c.downloadToFile(row.id, file)
            } else {
                val raw = if (versionId != null) {
                    c.downloadVersion(row.id, versionId)
                } else {
                    c.download(row.id)
                }
                if (raw.size > 300_000_000) {
                    throw RuntimeException("Too large to preview (${raw.size / 1_000_000} MB)")
                }
                val content = if (encrypted) decryptBody(c, row, raw) else raw
                file.writeBytes(content)
            }
        }
        return file.absolutePath
    }

    /** The tile of a clip: the frame at ~20% of it (capped at 10s) -
     *  past the black intro, before the credits, the way every gallery
     *  pulls one. An unencrypted row lets MediaMetadataRetriever seek
     *  over HTTP with the session cookie (no download at all); an
     *  encrypted one plays from the media cache. */
    private fun videoFrame(c: ApiClient, row: Row): Bitmap? {
        val retriever = android.media.MediaMetadataRetriever()
        try {
            if (row.encVersion > 0) {
                retriever.setDataSource(mediaFile(c, row, null, 0))
            } else {
                retriever.setDataSource(
                    "${c.baseUrl}/api/files/download?id=${row.id}",
                    mapOf("Cookie" to "fxcloud_session=${c.sessionCookie ?: ""}")
                )
            }
            val millis = retriever.extractMetadata(
                android.media.MediaMetadataRetriever.METADATA_KEY_DURATION
            )?.toLongOrNull() ?: 0L
            val atUs = minOf(millis * 1000 / 5, 10_000_000L)
            return retriever.getFrameAtTime(
                atUs,
                android.media.MediaMetadataRetriever.OPTION_CLOSEST
            )
        } finally {
            retriever.release()
        }
    }

    /** The in-memory kinds (image, PDF, text): download, unwrap,
     *  decrypt, render. Media never comes here - it plays from a file
     *  (see mediaFile). */
    private fun memoryPreview(
        c: ApiClient,
        row: Row,
        kind: Kind,
        versionId: Long?,
        versionEnc: Int
    ): Preview {
        val raw = if (versionId != null) {
            c.downloadVersion(row.id, versionId)
        } else {
            c.download(row.id)
        }
        if (raw.size > 50_000_000) {
            throw RuntimeException("Too large to preview (${raw.size / 1_000_000} MB)")
        }
        // A version carries its own enc_version: a save from the
        // plaintext era stays plaintext even if today's row is
        // encrypted (the server's rule for version downloads).
        val encrypted =
            if (versionId != null) versionEnc > 0 else row.encVersion > 0
        val content = if (encrypted) decryptBody(c, row, raw) else raw
        return when (kind) {
            Kind.IMAGE -> {
                val bitmap = decodeImage(content)
                    ?: throw RuntimeException("This image cannot be displayed")
                Preview(row, kind, bitmap = bitmap, allowRotate = versionId == null)
            }
            Kind.PDF -> {
                val (pages, total) = renderPdf(content)
                if (pages.isEmpty()) {
                    throw RuntimeException("This PDF cannot be displayed")
                }
                Preview(
                    row, kind, pages = pages, pdfTotal = total,
                    allowRotate = versionId == null
                )
            }
            else -> {
                if (content.size > 4_000_000) {
                    throw RuntimeException(
                        "Text too large to display (${content.size / 1_000} KB)"
                    )
                }
                Preview(
                    row, kind, text = String(content, Charsets.UTF_8),
                    allowRotate = versionId == null
                )
            }
        }
    }

    private fun loadPreview(row: Row, versionId: Long? = null, versionEnc: Int = 0) {
        val c = api ?: return
        val kind = previewKind(row.name, row.mime)
        if (kind == Kind.OFFICE) {
            // The web opens the editor on click; so does the app - there
            // is nothing to preview, the editor owns the screen.
            if (versionId == null) openOffice(row)
            return
        }
        if (kind == Kind.OTHER) {
            val ext = row.name.substringAfterLast('.', "").uppercase()
            notice = getString(R.string.s_1_preview_comes_later_image_text_pdf_and_html_open_today, ext)
            return
        }
        busy = true
        notice = null
        previewLoads++
        val seq = ++previewLoadSeq
        Thread {
            try {
                val shown = if (kind == Kind.VIDEO || kind == Kind.AUDIO) {
                    // Media plays from a cache file - see mediaFile.
                    Preview(
                        row, kind,
                        mediaPath = mediaFile(c, row, versionId, versionEnc),
                        allowRotate = false
                    )
                } else {
                    memoryPreview(c, row, kind, versionId, versionEnc)
                }
                runOnUiThread {
                    previewLoads--
                    if (seq == previewLoadSeq) preview = shown
                    // Only the last load in flight owns the busy flag;
                    // a newer one keeps it until it lands.
                    if (previewLoads <= 0) busy = false
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    previewLoads--
                    if (seq == previewLoadSeq) {
                        notice = getString(R.string.preview_failed_1, e.message)
                    }
                    if (previewLoads <= 0) busy = false
                }
            }
        }.start()
    }

    /** Close the office editor. For an encrypted row the engine's save
     *  comes home re-encrypted under the row's own key (the key does not
     *  change on overwrite - DECISION 5 - so the record goes back
     *  verbatim) as a new version; the row itself never held engine
     *  plaintext (office.md section 16). 404 means nothing was saved. */
    private fun closeOffice() {
        val o = office ?: return
        office = null
        val row = o.encRow
        val c = api
        if (row == null || c == null) {
            loadTree()
            return
        }
        busy = true
        notice = null
        Thread {
            try {
                val plain = c.officeEncResult(row.id)
                if (plain != null) {
                    val rk = rootKey ?: throw RuntimeException("Locked - unlock first")
                    val encKey = row.encKey
                        ?: throw RuntimeException("This row carries no key record")
                    val parentKey = Chain.keyFor(c, rk, row.parentId)
                    val contentKey = FxCore.unwrapChild(parentKey, row.id, encKey)
                    val header = FxCore.encryptHeader(contentKey)
                    c.putContentRaw(row.id, encKey, false) { out ->
                        out.write(header)
                        var index = 0
                        var off = 0
                        while (off < plain.size) {
                            val n = minOf(SyncEngine.ENC_CHUNK, plain.size - off)
                            out.write(
                                FxCore.encryptChunk(
                                    row.id, contentKey, header, index,
                                    plain.copyOfRange(off, off + n)
                                )
                            )
                            off += n
                            index++
                        }
                    }
                }
                c.officeEncClose(row.id)
                runOnUiThread {
                    busy = false
                    loadTree()
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.preview_failed_1, e.message)
                }
            }
        }.start()
    }

    /** The office editor (concepts/office.md): one POST mints the WOPI
     *  session and the response carries everything the WebView needs.
     *  An encrypted row hands its decrypted source over first (section
     *  16) - the engine and the server never see a key, the row stays
     *  ciphertext. */
    private fun openOffice(row: Row) {
        val c = api ?: return
        busy = true
        notice = null
        Thread {
            try {
                if (row.encVersion > 0) {
                    // decryptBody walks the key chain (root -> parent ->
                    // content key) and turns the FXE1 container into the
                    // plaintext the engine will edit.
                    val plain = decryptBody(c, row, c.download(row.id))
                    c.officeEncSource(row.id, plain)
                }
                val cfg = c.officeStart(row.id)
                runOnUiThread {
                    busy = false
                    office = Office(
                        row.name,
                        cfg,
                        if (row.encVersion > 0) row else null
                    )
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.preview_failed_1, e.message)
                }
            }
        }.start()
    }

    /** The tester's channel (the checklist lives in the dialog - the
     *  guidance and the pipe in one place). The note goes to the admin's
     *  mailbox with its sender named; one per minute keeps it human. */
    @Composable
    private fun FeedbackDialogUi() {
        AlertDialog(
            onDismissRequest = { feedbackOpen = false },
            title = { Text(getString(R.string.feedback_title)) },
            text = {
                Column {
                    Text(getString(R.string.feedback_hint), fontSize = 13.sp)
                    Spacer(Modifier.height(8.dp))
                    Text(
                        getString(R.string.feedback_tried),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    listOf(
                        "videos" to R.string.feedback_try_videos,
                        "share" to R.string.feedback_try_share,
                        "reset" to R.string.feedback_try_reset,
                        "office" to R.string.feedback_try_office
                    ).forEach { (code, label) ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(
                                checked = code in feedbackTried,
                                onCheckedChange = {
                                    feedbackTried =
                                        if (code in feedbackTried) feedbackTried - code
                                        else feedbackTried + code
                                }
                            )
                            Text(getString(label), fontSize = 13.sp)
                        }
                    }
                    OutlinedTextField(
                        value = feedbackText,
                        onValueChange = { feedbackText = it },
                        modifier = Modifier.fillMaxWidth().height(120.dp),
                        maxLines = 6
                    )
                    if (feedbackStatus.isNotEmpty()) {
                        Text(
                            feedbackStatus,
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.error
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    {
                        val c = api
                        val text = feedbackText
                        val tried = feedbackTried.toList()
                        feedbackStatus = ""
                        if (c != null) {
                            Thread {
                                try {
                                    c.feedback(text, tried)
                                    runOnUiThread {
                                        feedbackStatus =
                                            getString(R.string.feedback_sent)
                                        // The thank-you is the receipt:
                                        // seen, then the dialog gets out
                                        // of the way.
                                        android.os.Handler(
                                            android.os.Looper.getMainLooper()
                                        ).postDelayed({ feedbackOpen = false }, 1200)
                                    }
                                } catch (e: Throwable) {
                                    runOnUiThread {
                                        feedbackStatus =
                                            getString(R.string.feedback_failed)
                                    }
                                }
                            }.start()
                        }
                    },
                    enabled = feedbackText.isNotBlank() || feedbackTried.isNotEmpty()
                ) {
                    Text(getString(R.string.feedback_send))
                }
            },
            dismissButton = {
                TextButton({ feedbackOpen = false }) {
                    Text(getString(R.string.u2190_back))
                }
            }
        )
    }

    /** The office editor's screen: a thin bar over the engine's page, so
     *  the editor owns the viewport like its own tab (the web's overlay
     *  is the same idea). Closing drops the WebView - the engine flushes
     *  its document on unload - and the listing reloads so size and mtime
     *  show the save. */
    @Composable
    private fun OfficeUi(o: Office) {
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                TextButton({ closeOffice() }) {
                    Text(getString(R.string.u2190_back))
                }
                Text(
                    o.name,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            AndroidView(
                factory = { ctx ->
                    WebView(ctx).apply {
                        // The editor is a web app: scripts and storage on
                        // (unlike the sandboxed HTML preview).
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.mediaPlaybackRequiresUserGesture = false
                        webViewClient = android.webkit.WebViewClient()
                    }
                },
                update = { wv ->
                    if (wv.tag != o) {
                        wv.tag = o
                        if (o.cfg.optString("mode") == "form") {
                            // The official WOPI host page flow: the token
                            // is POSTed into it (concepts/office.md 5).
                            val fields = listOf(
                                "access_token" to o.cfg.optString("access_token"),
                                "access_token_ttl" to
                                    o.cfg.optLong("access_token_ttl").toString()
                            ).joinToString("") { (n, v) ->
                                "<input type=\"hidden\" name=\"$n\" value=\"$v\">"
                            }
                            wv.loadDataWithBaseURL(
                                null,
                                "<!DOCTYPE html><html><body" +
                                    " onload=\"document.forms[0].submit()\">" +
                                    "<form method=\"post\" action=\"" +
                                    o.cfg.optString("url") + "\">" + fields +
                                    "</form></body></html>",
                                "text/html", "utf-8", null
                            )
                        } else {
                            wv.loadUrl(o.cfg.optString("url"))
                        }
                    }
                },
                onRelease = { wv -> wv.destroy() },
                modifier = Modifier.fillMaxSize()
            )
        }
    }

    /** One step through the folder's gallery - the web's arrow
     *  buttons as a gesture: every previewable entry in tree order,
     *  no wrap at the ends. A version stand is history, not part of
     *  a gallery, so it never steps. */
    private fun swipePreview(step: Int) {
        val current = preview ?: return
        if (!current.allowRotate) return
        val gallery = rows.filter {
            !it.isDir && previewKind(it.name, it.mime) != Kind.OTHER &&
                (showHidden || !it.name.startsWith("."))
        }
        val index = gallery.indexOfFirst { it.id == current.row.id }
        if (index < 0) return
        val target = gallery.getOrNull(index + step) ?: return
        loadPreview(target)
    }

    /**
     * Decode with a sample size (a modern phone photo would otherwise
     * cost hundreds of MB) and honour the EXIF orientation every
     * camera tags - without it, portraits lie on their side.
     */
    private fun decodeImage(bytes: ByteArray, maxDim: Int = 4096): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        var sample = 1
        while (bounds.outWidth / sample > maxDim || bounds.outHeight / sample > maxDim) {
            sample *= 2
        }
        val bitmap = BitmapFactory.decodeByteArray(
            bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample }
        ) ?: return null
        val orientation = try {
            ExifInterface(ByteArrayInputStream(bytes)).getAttributeInt(
                ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL
            )
        } catch (e: Throwable) {
            ExifInterface.ORIENTATION_NORMAL
        }
        val degrees = when (orientation) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> 0f
        }
        if (degrees == 0f) return bitmap
        val matrix = Matrix().apply { postRotate(degrees) }
        return Bitmap.createBitmap(
            bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true
        ) ?: bitmap
    }

    /**
     * Render a PDF to page bitmaps with the platform's PdfRenderer -
     * no dependency to add (S5: the encrypted-account PDF gap). Bounded
     * on purpose:15 pages at800px width, a longer document says so
     * instead of eating memory. Explicit closes everywhere: PdfRenderer
     * only implements AutoCloseable from API29 and this app supports26.
     */
    private fun renderPdf(bytes: ByteArray): Pair<List<Bitmap>, Int> {
        val file = File(cacheDir, "preview.pdf")
        try {
            file.writeBytes(bytes)
            val pfd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
            val renderer = PdfRenderer(pfd)
            try {
                val total = renderer.pageCount
                val take = minOf(total,15)
                val out = ArrayList<Bitmap>(take)
                for (i in 0 until take) {
                    val page = renderer.openPage(i)
                    try {
                        val width =800
                        val height = ((page.height.toFloat() / page.width) * width)
                            .toInt().coerceAtLeast(1)
                        val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                        page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                        out.add(bmp)
                    } finally {
                        page.close()
                    }
                }
                return out to total
            } finally {
                renderer.close()
                pfd.close()
            }
        } finally {
            file.delete()
        }
    }

    // ------------------------------------------------------------- upload (S3c)

    private fun startUpload() {
        if (busy) return
        pickFile.launch("*/*")
    }

    private fun startFolderUpload() {
        if (busy) return
        pickFolder.launch(null)
    }

    /** The shared upload core, now in SyncEngine.pushFile (the folder
     *  sync walks the same path): this wrapper reads the tab's root
     *  key at call time - create, names_enc rename dance, fresh file
     *  key, PUT, discard on failure. Every upload path - one file, a
     *  multi-selection, a whole tree - ends here. */
    private fun uploadOne(
        c: ApiClient,
        target: Long?,
        name: String,
        source: SyncEngine.Source,
        size: Long,
        namesEnc: Boolean
    ) {
        SyncEngine.pushFile(
            c, rootKey, target, name, source, size, namesEnc, encryptUploads
        )
    }

    /** Rename one row: plaintext straight through, a name-at-rest row
     *  wrapped under its parent's key like every other write in a
     *  flagged folder (the server only ever stores the blob - the
     *  plaintext name never travels). The dialog prefills the
     *  decrypted name, so the wrap happens on whatever comes back. */
    private fun renameRow(row: Row, newName: String) {
        val c = api ?: return
        if (busy || newName.isBlank() || newName == row.name) return
        if (row.nameEnc != 0 && rootKey == null) {
            notice = getString(R.string.locked_unlock_first)
            return
        }
        busy = true
        notice = null
        Thread {
            try {
                val stored = if (row.nameEnc != 0) {
                    val key = rootKey
                        ?: throw RuntimeException("Locked - unlock first")
                    val parentKey = Chain.keyFor(c, key, row.parentId)
                    val wrapped = FxCore.wrapChild(
                        parentKey, row.id, newName.toByteArray(Charsets.UTF_8)
                    )
                    java.util.Base64.getUrlEncoder().encodeToString(wrapped)
                } else {
                    newName
                }
                c.rename(row.id, stored)
                runOnUiThread {
                    busy = false
                    loadTree()
                    notice = getString(R.string.renamed_to_1, newName)
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.rename_failed_1, e.message)
                }
            }
        }.start()
    }

    /** One, a multi-selection or a whole selection: every URI is read,
     *  checked and pushed through uploadOne in order, the notice
     *  counting along like the tree walk's. What was uploaded stays
     *  when one fails - the message says how far it got. */
    private fun doUpload(uris: List<Uri>) {
        val c = api ?: return
        if (uris.isEmpty() || busy) return
        val target = parent
        val namesEnc = rootKey != null && crumbs.lastOrNull()?.namesEnc == 1
        busy = true
        notice = null
        Thread {
            var done = 0
            var lastName = ""
            try {
                for (uri in uris) {
                    val name = queryName(uri) ?: "upload.bin"
                    // Streamed: a shared clip is hundreds of MB and the
                    // app has no reason to hold it (the 50 MB ceiling is
                    // gone with the buffering).
                    val source = SyncEngine.Source {
                        contentResolver.openInputStream(uri)
                            ?: throw RuntimeException("Cannot read $name")
                    }
                    uploadOne(c, target, name, source, -1, namesEnc)
                    lastName = name
                    done++
                    if (uris.size > 1) {
                        runOnUiThread { notice = getString(R.string.uploading_1_of_2, done, uris.size) }
                    }
                }
                val message =
                    if (uris.size == 1) "Uploaded $lastName" else "Uploaded $done files"
                runOnUiThread {
                    busy = false
                    loadTree() // clears the notice; set it after
                    notice = message
                }
            } catch (e: Throwable) {
                val soFar = done
                val total = uris.size
                runOnUiThread {
                    busy = false
                    notice =
                        if (total > 1 && soFar > 0) {
                            "Stopped after $soFar of $total: ${e.message}"
                        } else {
                            "Upload failed: ${e.message}"
                        }
                }
            }
        }.start()
    }

    /**
     * The folder upload: SAF hands over the picked tree,
     * DocumentsContract walks it (no dependency beyond the platform),
     * folders are created on the way - they inherit names_enc from
     * their parent, so one value covers the whole walk - and every
     * file ends in uploadOne. One unreadable entry stops the walk
     * honestly: what was uploaded stays, the message says how far it
     * got.
     */
    private fun doUploadTree(treeUri: Uri) {
        val c = api ?: return
        if (busy) return
        val target = parent
        val namesEnc = rootKey != null && crumbs.lastOrNull()?.namesEnc == 1
        busy = true
        notice = null
        Thread {
            var done = 0
            try {
                val resolver = contentResolver
                fun walk(docId: String, dest: Long?) {
                    val children =
                        DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, docId)
                    resolver.query(
                        children,
                        arrayOf(
                            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                            DocumentsContract.Document.COLUMN_MIME_TYPE
                        ),
                        null, null, null
                    )?.use { cursor ->
                        while (cursor.moveToNext()) {
                            val childId = cursor.getString(0)
                            val name = cursor.getString(1)
                            val mime = cursor.getString(2)
                            if (name == null) continue
                            if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                                walk(childId, c.createFolder(dest, name))
                            } else {
                                val childUri = DocumentsContract
                                    .buildDocumentUriUsingTree(treeUri, childId)
                                // Streamed like the single-file path: a
                                // tree of clips must not need the RAM.
                                val source = SyncEngine.Source {
                                    resolver.openInputStream(childUri)
                                        ?: throw RuntimeException("Cannot read $name")
                                }
                                uploadOne(c, dest, name, source, -1, namesEnc)
                                done++
                                runOnUiThread { notice = getString(R.string.uploading_1_files, done) }
                            }
                        }
                    }
                }
                walk(DocumentsContract.getTreeDocumentId(treeUri), target)
                runOnUiThread {
                    busy = false
                    loadTree() // clears the notice; set it after
                    notice = getString(R.string.uploaded_1_files, done)
                }
            } catch (e: Throwable) {
                val soFar = done
                runOnUiThread {
                    busy = false
                    notice = if (soFar > 0) {
                        "Upload stopped after $soFar files: ${e.message}"
                    } else {
                        "Upload failed: ${e.message}"
                    }
                }
            }
        }.start()
    }

    private fun queryName(uri: Uri): String? {
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) return cursor.getString(idx)
                }
            }
        return null
    }

    // ------------------------------------------------------------ sharing (S4a)

    /** Open the share screen for one row or a selection (the row menu
     *  and the selection bar both land here). */
    private fun openShare(targets: List<Row>) {
        val c = api ?: return
        if (busy || targets.isEmpty()) return
        shareFor = targets
        shareTarget = null
        shareKey = null
        sharePerms = setOf(1, 2, 4, 8, 16)
        shareDialog = null
        selection = emptySet()
        busy = true
        notice = null
        Thread {
            try {
                val users = c.users()
                // Existing shares only make sense item by item, like the
                // web's bulk selection says.
                val outgoing =
                    if (targets.size == 1) c.outgoingShares(targets[0].id) else emptyList()
                runOnUiThread {
                    shareTargets = users
                    shareOutgoing = outgoing
                    busy = false
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    shareFor = null
                    notice = getString(R.string.share_1, e.message)
                }
            }
        }.start()
    }

    /** The grantee's fingerprint line (web's showShareFingerprint). */
    private fun selectShareTarget(user: String) {
        val c = api ?: return
        shareTarget = user
        shareKey = null
        busy = true
        Thread {
            try {
                val key = c.publicKeyOf(user)
                runOnUiThread {
                    shareKey = key
                    busy = false
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = e.message
                }
            }
        }.start()
    }

    /** The web's shareAdd: keys first, TOFU, then seal. */
    private fun confirmShare() {
        val c = api ?: return
        val rows = shareFor ?: return
        val user = shareTarget ?: run {
            notice = getString(R.string.pick_an_account_first)
            return
        }
        val mask = sharePerms.sum()
        busy = true
        notice = null
        Thread {
            try {
                val key = c.publicKeyOf(user)
                if (key == null) {
                    // No key row: plaintext shares still work, anything
                    // encrypted below stays unreadable for them - say it.
                    val keyed = rows.any { it.encVersion > 0 || it.isDir }
                    runOnUiThread {
                        busy = false
                        if (keyed) {
                            shareDialog = ShareDialog.NoKey(user, mask)
                        } else {
                            doSealShare(rows, user, null, mask)
                        }
                    }
                    return@Thread
                }
                val known = peerFingerprint(user)
                runOnUiThread {
                    busy = false
                    when {
                        known == null ->
                            shareDialog = ShareDialog.FirstUse(user, key.fingerprint, key.public, mask)
                        known != key.fingerprint ->
                            shareDialog = ShareDialog.Changed(
                                user, known, key.fingerprint, key.public, mask
                            )
                        else -> doSealShare(rows, user, key.public, mask)
                    }
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = e.message
                }
            }
        }.start()
    }

    /** Seal (5.5) and POST - one envelope per item, plus the N4 label
     *  per flagged row; a single request for the whole selection. */
    private fun doSealShare(rows: List<Row>, user: String, pub: String?, mask: Int) {
        val c = api ?: return
        // Names at rest (N4): a flagged plaintext file has no key to
        // wrap its label under - the server refuses that shape too.
        val bareFlagged = rows.filter { it.nameEnc != 0 && !it.isDir && it.encVersion == 0 }
        if (bareFlagged.isNotEmpty()) {
            notice = getString(R.string.a_flagged_name_on_a_plaintext_file_there_is_nothing_to_seal)
            return
        }
        busy = true
        notice = null
        Thread {
            try {
                val items = ArrayList<ApiClient.ShareItem>()
                if (pub != null) {
                    val rk = rootKey
                        ?: throw RuntimeException("Locked - unlock first")
                    for (r in rows) {
                        val sealKey = Chain.shareSealValue(c, rk, r)
                        var envelope: String? = null
                        var label: String? = null
                        if (sealKey != null) {
                            val sealed = FxCore.eciesSeal(
                                Chain.decodeB64(pub), sealKey, r.id, user
                            )
                            envelope =
                                java.util.Base64.getEncoder().encodeToString(sealed)
                            label = Chain.shareLabel(r, sealKey, user)
                        }
                        items.add(ApiClient.ShareItem(r.id, envelope, label))
                    }
                } else {
                    // No keys: plaintext items go through as they are.
                    for (r in rows) items.add(ApiClient.ShareItem(r.id, null, null))
                }
                val out = c.shareBatch(items, user, mask)
                val ok = out.optJSONArray("ok") ?: JSONArray()
                val failed = out.optJSONArray("failed") ?: JSONArray()
                val detail = if (failed.length() > 0) {
                    val f = failed.optJSONObject(0)
                    val err = f?.optString("error")?.takeIf { it.isNotEmpty() }
                        ?: f?.optString("name") ?: "unknown"
                    ", ${failed.length()} failed: $err"
                } else {
                    ""
                }
                val single = rows.singleOrNull()
                runOnUiThread {
                    busy = false
                    notice = if (ok.length() > 0) {
                        "Shared with $user$detail"
                    } else {
                        "Nothing shared$detail"
                    }
                    if (single != null) refreshOutgoing(c, single)
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.share_failed_1, e.message)
                }
            }
        }.start()
    }

    private fun refreshOutgoing(c: ApiClient, row: Row) {
        Thread {
            try {
                val outgoing = c.outgoingShares(row.id)
                runOnUiThread { shareOutgoing = outgoing }
            } catch (e: Throwable) {
                // the list stays as it was
            }
        }.start()
    }

    /** Revoke one of my shares (DELETE /api/shares/{id}). */
    private fun revokeShare(id: Long) {
        val c = api ?: return
        // The list only exists for a single item (like the web's bulk
        // selection says), so refresh against that row.
        val row = shareFor?.singleOrNull() ?: return
        if (busy) return
        busy = true
        Thread {
            try {
                c.revokeShare(id)
                val outgoing = c.outgoingShares(row.id)
                runOnUiThread {
                    shareOutgoing = outgoing
                    busy = false
                    notice = getString(R.string.share_revoked)
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.revoke_failed_1, e.message)
                }
            }
        }.start()
    }

    /** Trust on first use (DECISION 6): a hash of a published key -
     *  the one thing the web keeps in localStorage, and the app keeps
     *  in prefs. It opens nothing. */
    private fun peerFingerprint(user: String): String? = try {
        val raw = prefs.getString("peerfp", null) ?: return null
        JSONObject(raw).optString(user).takeIf { it.isNotEmpty() }
    } catch (e: Throwable) {
        null
    }

    private fun rememberPeer(user: String, fingerprint: String) {
        val obj = try {
            JSONObject(prefs.getString("peerfp", null) ?: "{}")
        } catch (e: Throwable) {
            JSONObject()
        }
        obj.put(user, fingerprint)
        prefs.edit().putString("peerfp", obj.toString()).apply()
    }

    /** The web's formatFingerprint:8-8-8-8 hex groups. */
    private fun formatFingerprint(hex: String): String {
        val s = hex.lowercase()
        return if (s.length == 32) s.chunked(8).joinToString(" ") else s
    }

    // ------------------------------------------------- row actions (S5 early)

    /** Save-to-device: a file's bytes (decrypted here when the row is
     *  encrypted), or a folder as a zip - the server packs plaintext
     *  subtrees itself (it walks them), while an encrypted subtree is
     *  packed here, member by member, because the server holds no keys
     *  (files.rs, DECISION 8). */
    private fun startDownload(row: Row) {
        downloadRow = row
        saveDocument.launch(if (row.isDir) row.name + ".zip" else row.name)
    }

    private fun finishDownload(uri: Uri) {
        val row = downloadRow ?: return
        downloadRow = null
        val c = api ?: return
        busy = true
        notice = null
        Thread {
            try {
                val out = contentResolver.openOutputStream(uri)
                    ?: throw RuntimeException("no stream for the destination")
                out.use { dst ->
                    when {
                        row.isDir && !subtreeHasEncrypted(c, row) -> {
                            val reply = c.post(
                                "/api/files/zip",
                                JSONObject().put("ids", org.json.JSONArray().put(row.id))
                            )
                            if (reply.code != 200) {
                                throw RuntimeException(
                                    JSONObject(reply.body).optString("error", "zip failed")
                                )
                            }
                            val token = JSONObject(reply.body).getString("token")
                            c.downloadTo("/api/files/zip?token=$token", dst)
                        }
                        row.isDir -> zipEncryptedSubtree(c, row, dst)
                        row.encVersion > 0 ->
                            dst.write(decryptBody(c, row, c.download(row.id)))
                        else -> c.downloadTo("/api/files/download?id=${row.id}", dst)
                    }
                }
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.download_saved, row.name)
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.download_failed, e.message)
                }
            }
        }.start()
    }

    /** Any encrypted member below this row? The server's zip refuses
     *  ciphertext (it has no keys to write plaintext members), so those
     *  subtrees are packed on this side. */
    private fun subtreeHasEncrypted(c: ApiClient, dir: Row): Boolean {
        val reply = c.get("/api/files?parent=${dir.id}")
        if (reply.code != 200) throw RuntimeException("Listing failed (${reply.code})")
        val arr = JSONObject(reply.body).getJSONArray("entries")
        for (i in 0 until arr.length()) {
            val e = Row.from(arr.getJSONObject(i))
            if (e.encVersion > 0) return true
            if (e.isDir && subtreeHasEncrypted(c, e)) return true
        }
        return false
    }

    /** Pack an encrypted subtree here: one member in memory at a time
     *  (the FXE1 decrypt is whole-buffer), plaintext members stream
     *  through untouched. */
    private fun zipEncryptedSubtree(c: ApiClient, root: Row, out: java.io.OutputStream) {
        val zip = java.util.zip.ZipOutputStream(out.buffered())
        fun walk(dir: Row, prefix: String) {
            val reply = c.get("/api/files?parent=${dir.id}")
            if (reply.code != 200) throw RuntimeException("Listing failed (${reply.code})")
            val arr = JSONObject(reply.body).getJSONArray("entries")
            for (i in 0 until arr.length()) {
                val e = Row.from(arr.getJSONObject(i))
                val path = prefix + e.name
                if (e.isDir) {
                    zip.putNextEntry(java.util.zip.ZipEntry(path + "/"))
                    zip.closeEntry()
                    walk(e, path + "/")
                } else {
                    zip.putNextEntry(java.util.zip.ZipEntry(path))
                    if (e.encVersion > 0) {
                        // Whole-buffer decrypt: one file at a time, and a
                        // cap so a multi-GB member cannot take the app down.
                        if (e.size > 512L * 1024 * 1024) {
                            throw RuntimeException("file too large to decrypt in memory")
                        }
                        zip.write(decryptBody(c, e, c.download(e.id)))
                    } else {
                        c.downloadTo("/api/files/download?id=${e.id}", zip)
                    }
                    zip.closeEntry()
                }
            }
        }
        zip.putNextEntry(java.util.zip.ZipEntry(root.name + "/"))
        zip.closeEntry()
        walk(root, root.name + "/")
        zip.finish()
        zip.flush()
    }

    /** The ⋮ menu of one row: share, copy, move, download, delete. */
    /** Decrypt rows in place: the mirror of the migration - the
     *  client decrypted the bytes itself and the server flips the row
     *  to plaintext with history=drop (the versions would lose the
     *  key that lives on the row, exactly as encrypting dropped the
     *  plaintext's). */
    private fun decryptRows(rows: List<Row>) {
        val c = api ?: return
        if (busy || rows.isEmpty()) return
        if (rootKey == null) {
            notice = getString(R.string.locked_unlock_first)
            return
        }
        busy = true
        notice = null
        Thread {
            try {
                for (row in rows) {
                    val raw = c.download(row.id)
                    val plain = decryptBody(c, row, raw)
                    c.putContentRaw(row.id, null, dropHistory = true, decrypt = true) { out ->
                        out.write(plain)
                    }
                }
                runOnUiThread {
                    busy = false
                    loadTree()
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.decrypt_failed, e.message)
                }
            }
        }.start()
    }

    /** Every encrypted file below a folder: one tree call, one walk,
     *  one PUT per file (the subtree's way back). */
    private fun decryptFolder(folderId: Long) {
        val c = api ?: return
        if (busy) return
        if (rootKey == null) {
            notice = getString(R.string.locked_unlock_first)
            return
        }
        busy = true
        notice = null
        Thread {
            try {
                val tree = c.searchTree()
                val entries = tree.optJSONArray("entries") ?: org.json.JSONArray()
                val byParent = HashMap<Long, MutableList<org.json.JSONObject>>()
                for (i in 0 until entries.length()) {
                    val o = entries.getJSONObject(i)
                    if (o.isNull("parent_id")) continue
                    val list = byParent.getOrPut(o.getLong("parent_id")) { ArrayList() }
                    list.add(o)
                }
                val targets = ArrayList<Row>()
                val stack = ArrayList<Long>().apply { add(folderId) }
                while (stack.isNotEmpty()) {
                    for (child in byParent.remove(stack.removeAt(stack.size - 1)) ?: emptyList()) {
                        if (child.optBoolean("is_dir")) stack.add(child.getLong("id"))
                        else if (child.optLong("enc_version") > 0) targets.add(Row.from(child))
                    }
                }
                for (row in targets) {
                    val raw = c.download(row.id)
                    val plain = decryptBody(c, row, raw)
                    c.putContentRaw(row.id, null, dropHistory = true, decrypt = true) { out ->
                        out.write(plain)
                    }
                }
                runOnUiThread {
                    busy = false
                    loadTree()
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.decrypt_failed, e.message)
                }
            }
        }.start()
    }

    /** The decrypt confirmation: the honest price first - the versions
     *  go with the content, exactly as they went when it was
     *  encrypted - then yes or no. */
    @Composable
    private fun DecryptConfirmUi(rows: List<Row>) {
        AlertDialog(
            onDismissRequest = { decryptConfirm = null },
            title = { Text(getString(R.string.decrypt_menu)) },
            text = { Text(getString(R.string.decrypt_confirm)) },
            confirmButton = {
                TextButton({
                    val target = rows.firstOrNull()
                    decryptConfirm = null
                    if (target != null && target.isDir) decryptFolder(target.id)
                    else decryptRows(rows)
                }) {
                    Text(
                        getString(R.string.decrypt_menu),
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            },
            dismissButton = {
                TextButton({ decryptConfirm = null }) {
                    Text(getString(R.string.cancel_13))
                }
            }
        )
    }

    @Composable
    private fun RowMenuUi(row: Row) {
        AlertDialog(
            onDismissRequest = { rowMenu = null },
            title = { Text(row.name, maxLines = 2) },
            text = {
                Column {
                    ActionRow(getString(R.string.share_3)) {
                        rowMenu = null
                        openShare(listOf(row))
                    }
                    // The field report: files come in but cannot go out -
                    // the row menu gains its way out (files and folders).
                    ActionRow(getString(R.string.download)) {
                        rowMenu = null
                        startDownload(row)
                    }
                    if (!row.isDir) {
                        ActionRow(getString(R.string.versions)) {
                            rowMenu = null
                            openVersions(row)
                        }
                        // The mirror of the migration: this row goes
                        // back to plaintext (the confirm names the
                        // price - the versions).
                        if (row.encVersion > 0) {
                            ActionRow(getString(R.string.decrypt_menu)) {
                                rowMenu = null
                                decryptConfirm = listOf(row)
                            }
                        }
                    }
                    // Known to hold encrypted rows (the listing's
                    // note): the subtree's way back.
                    if (row.isDir && folderHasEnc.contains(row.id)) {
                        ActionRow(getString(R.string.decrypt_menu)) {
                            rowMenu = null
                            decryptConfirm = listOf(row)
                        }
                    }
                    ActionRow(getString(R.string.copy_3)) {
                        rowMenu = null
                        startTransfer(listOf(row), copy = true)
                    }
                    ActionRow(getString(R.string.move_2)) {
                        rowMenu = null
                        startTransfer(listOf(row), copy = false)
                    }
                    ActionRow(getString(R.string.rename_2)) {
                        rowMenu = null
                        createTargetId = row.id
                        createName = row.name
                        createDialog = CreateKind.ROW_RENAME
                    }
                    ActionRow(getString(R.string.delete_5), danger = true) {
                        rowMenu = null
                        deleteConfirm = listOf(row)
                    }
                }
            },
            confirmButton = {
                TextButton({ rowMenu = null }) { Text(getString(R.string.close_3)) }
            }
        )
    }

    @Composable
    private fun ActionRow(label: String, danger: Boolean = false, onClick: () -> Unit) {
        Text(
            label,
            color = if (danger) MaterialTheme.colorScheme.error
            else MaterialTheme.colorScheme.onSurface,
            fontSize = 16.sp,
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onClick)
                .padding(vertical = 12.dp)
        )
    }

    /** The selection bar: count plus the same actions in a ⋮ menu. */
    @Composable
    private fun SelectionActions() {
        var menuOpen by remember { mutableStateOf(false) }
        Text(
            getString(R.string.s_1_selected, selection.size),
            fontSize = 13.sp,
            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.8f),
            modifier = Modifier.padding(end = 4.dp)
        )
        Box {
            TextButton({ menuOpen = true }) { Text(getString(R.string.u22ee_2), fontSize = 18.sp) }
            DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                val targets = selectedRows()
                DropdownMenuItem(
                    text = { Text(getString(R.string.share_2)) },
                    onClick = { menuOpen = false; openShare(targets) }
                )
                DropdownMenuItem(
                    text = { Text(getString(R.string.copy_2)) },
                    onClick = { menuOpen = false; startTransfer(targets, copy = true) }
                )
                DropdownMenuItem(
                    text = { Text(getString(R.string.move)) },
                    onClick = { menuOpen = false; startTransfer(targets, copy = false) }
                )
                DropdownMenuItem(
                    text = { Text(getString(R.string.delete_4), color = MaterialTheme.colorScheme.error) },
                    onClick = { menuOpen = false; deleteConfirm = targets }
                )
            }
        }
    }

    /** The confirmation before anything goes to the trash. */
    @Composable
    private fun DeleteUi(items: List<Row>) {
        val n = items.size
        AlertDialog(
            onDismissRequest = { deleteConfirm = null },
            title = {
                Text(if (n == 1) "Move to trash?" else "Move $n items to the trash?")
            },
            text = {
                Text(
                    if (n == 1) {
                        "The file lands in the trash, restorable until it is " +
                            "purged - the web shows the trash view."
                    } else {
                        "The selection lands in the trash, restorable until " +
                            "it is purged."
                    }
                )
            },
            confirmButton = {
                TextButton({
                    deleteConfirm = null
                    doTrash(items)
                }) {
                    // The count grows the label ("Move 1234 to trash"):
                    // two lines max keeps it in the button row.
                    Text(
                        if (n == 1) "Move to trash" else "Move $n to trash",
                        maxLines = 2,
                        color = MaterialTheme.colorScheme.error
                    )
                }
            },
            dismissButton = {
                TextButton({ deleteConfirm = null }) { Text(getString(R.string.cancel_13)) }
            }
        )
    }

    private fun doTrash(items: List<Row>) {
        val c = api ?: return
        if (busy) return
        selection = emptySet()
        busy = true
        notice = null
        Thread {
            try {
                val out = c.trash(items.map { it.id })
                val failed = out.optJSONArray("failed")
                val failMsg =
                    if (failed != null && failed.length() > 0) ", ${failed.length()} failed" else ""
                runOnUiThread {
                    busy = false
                    loadTree()
                    notice = (if (items.size == 1) {
                        "Moved to the trash"
                    } else {
                        "Moved ${items.size} items to the trash"
                    }) + failMsg
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.delete_failed_1, e.message)
                }
            }
        }.start()
    }

    /** Copy/move: the listing becomes the destination picker (the web's
     *  transfer dialog, as a screen); Back cancels, the source folder
     *  is where the flow returns. */
    private fun startTransfer(rows: List<Row>, copy: Boolean) {
        if (busy || rows.isEmpty()) return
        selection = emptySet()
        rowMenu = null
        transfer = Transfer(rows, copy, parent)
        parent = null
        loadTree()
    }

    private fun cancelTransfer() {
        val from = transfer?.from
        transfer = null
        parent = from
        loadTree()
    }

    private fun executeTransfer() {
        val t = transfer ?: return
        val c = api ?: return
        if (busy) return
        val dest = parent // the folder the picker stands in
        busy = true
        notice = null
        Thread {
            try {
                val out = c.transfer(t.copy, t.rows.map { it.id }, dest)
                val failed = out.optJSONArray("failed")
                val failMsg =
                    if (failed != null && failed.length() > 0) ", ${failed.length()} failed" else ""
                val verb = if (t.copy) "Copied" else "Moved"
                val what = if (t.rows.size == 1) "1 item" else "${t.rows.size} items"
                runOnUiThread {
                    busy = false
                    transfer = null
                    parent = t.from
                    loadTree()
                    notice = getString(R.string.s_1_2_3, verb, what, failMsg)
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = (if (t.copy) "Copy failed: " else "Move failed: ") + e.message
                }
            }
        }.start()
    }

    /** Create an empty folder or file (the web's newFolder/newFile):
     *  names-at-rest get the temp+rename dance, an encrypted file gets
     *  an empty FXE1 container right away - encrypted from its first
     *  second, exactly like the web's writeText with "". */
    private fun createRow(kind: CreateKind, name: String) {
        val c = api ?: return
        if (busy) return
        val target = parent
        val namesEnc = rootKey != null && crumbs.lastOrNull()?.namesEnc == 1
        val needsKey = namesEnc || kind == CreateKind.FILE
        busy = true
        notice = null
        Thread {
            var createdId: Long? = null
            try {
                val rk = rootKey
                val parentKey =
                    if (needsKey && rk != null) Chain.ensureKey(c, rk, target) else null
                val temp = if (namesEnc) {
                    "n" + java.util.Base64.getUrlEncoder()
                        .encodeToString(Chain.randomBytes(16))
                } else {
                    null
                }
                val id = when (kind) {
                    CreateKind.FOLDER -> c.createFolder(target, temp ?: name)
                    // The group folder lives at the root by contract
                    // (group with a parent is a 400); the dialog's
                    // picker preselects, this only guards a stale id.
                    CreateKind.GROUP_FOLDER -> c.createFolder(
                        target, temp ?: name,
                        createGroupTarget ?: error("No group selected")
                    )
                    else -> c.createFile(target, temp ?: name)
                }
                createdId = id
                if (temp != null && parentKey != null) {
                    val wrapped = FxCore.wrapChild(
                        parentKey, id, name.toByteArray(Charsets.UTF_8)
                    )
                    c.rename(
                        id,
                        java.util.Base64.getUrlEncoder().encodeToString(wrapped)
                    )
                }
                if (kind == CreateKind.FILE) {
                    if (parentKey != null) {
                        val fileKey = Chain.randomBytes(32)
                        val wrappedKey = FxCore.wrapChild(parentKey, id, fileKey)
                        val container = FxCore.encryptBytes(id, fileKey, ByteArray(0))
                        c.putContent(
                            id, container,
                            java.util.Base64.getEncoder().encodeToString(wrappedKey)
                        )
                    } else {
                        c.putContent(id, ByteArray(0), null)
                    }
                }
                runOnUiThread {
                    busy = false
                    loadTree()
                    notice = getString(R.string.created_1, name)
                }
            } catch (e: Throwable) {
                createdId?.let { c.discard(it) }
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.create_failed_1, e.message)
                }
            }
        }.start()
    }

    /** The "＋" in the path bar: the web's toolbar trio as one menu. */
    @Composable
    private fun CreateMenu() {
        var open by remember { mutableStateOf(false) }
        // The group folder bootstraps from the root only (groups.md
        // section 6), so the membership list refreshes when the menu
        // opens there - always fresh, nothing to invalidate.
        LaunchedEffect(open) {
            if (open && parent == null) refreshMyGroups()
        }
        Box {
            IconButton({ open = true }, enabled = !busy) {
                Icon(
                    Icons.Default.Add,
                    contentDescription = getString(R.string.create),
                    tint = MaterialTheme.colorScheme.primary
                )
            }
            DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                DropdownMenuItem(
                    text = { Text(getString(R.string.new_folder)) },
                    onClick = {
                        open = false
                        createName = ""
                        createDialog = CreateKind.FOLDER
                    }
                )
                DropdownMenuItem(
                    text = { Text(getString(R.string.new_file)) },
                    onClick = {
                        open = false
                        createName = ""
                        createDialog = CreateKind.FILE
                    }
                )
                // Root only, and only for someone in at least one
                // group - the web's new-group-btn rule, verbatim.
                if (parent == null && myGroups.isNotEmpty()) {
                    DropdownMenuItem(
                        text = { Text(getString(R.string.new_group_folder)) },
                        onClick = {
                            open = false
                            createName = ""
                            createGroupTarget = myGroups.first().id
                            createDialog = CreateKind.GROUP_FOLDER
                        }
                    )
                }
                DropdownMenuItem(
                    text = { Text(getString(R.string.upload)) },
                    // The state at the moment of choosing: a quiet
                    // padlock while uploads are sealed (field report:
                    // subtle, not invisible).
                    trailingIcon = {
                        if (encryptUploads) {
                            Icon(Icons.Default.Lock, null, Modifier.size(16.dp))
                        }
                    },
                    onClick = {
                        open = false
                        startUpload()
                    }
                )
                DropdownMenuItem(
                    text = { Text(getString(R.string.upload_folder)) },
                    trailingIcon = {
                        if (encryptUploads) {
                            Icon(Icons.Default.Lock, null, Modifier.size(16.dp))
                        }
                    },
                    onClick = {
                        open = false
                        startFolderUpload()
                    }
                )
            }
        }
    }

    /** The name prompt for the create menu. */
    @Composable
    private fun CreateUi(kind: CreateKind) {
        AlertDialog(
            onDismissRequest = { createDialog = null },
            title = {
                Text(
                    when (kind) {
                        CreateKind.FOLDER -> "New folder"
                        CreateKind.FILE -> "New file"
                        CreateKind.GROUP_FOLDER -> "New group folder"
                        CreateKind.GROUP -> "New group"
                        CreateKind.GROUP_RENAME -> "Rename group"
                        CreateKind.ROW_RENAME -> "Rename"
                    }
                )
            },
            text = {
                Column {
                    OutlinedTextField(
                        createName, { createName = it },
                        label = {
                            Text(
                                when (kind) {
                                    CreateKind.FOLDER -> "Folder name"
                                    CreateKind.FILE -> "File name"
                                    CreateKind.GROUP_FOLDER -> "Folder name"
                                    CreateKind.GROUP -> "Group name"
                                    CreateKind.GROUP_RENAME -> "New name"
                                    CreateKind.ROW_RENAME -> "New name"
                                }
                            )
                        },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (kind == CreateKind.GROUP) {
                        Spacer(Modifier.height(8.dp))
                        OutlinedTextField(
                            createQuotaMib, { createQuotaMib = it },
                            label = { Text(getString(R.string.quota_mib_2)) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            getString(R.string.storage_budget_for_the_whole_group),
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                        )
                    }
                    if (kind == CreateKind.GROUP_FOLDER) {
                        Spacer(Modifier.height(8.dp))
                        var pickOpen by remember { mutableStateOf(false) }
                        Box {
                            TextButton(
                                { pickOpen = true },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    myGroups.find { it.id == createGroupTarget }?.name
                                        ?: "Choose a group"
                                )
                            }
                            DropdownMenu(pickOpen, { pickOpen = false }) {
                                myGroups.forEach { g ->
                                    DropdownMenuItem({ Text(g.name) }, onClick = {
                                        createGroupTarget = g.id
                                        pickOpen = false
                                    })
                                }
                            }
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(
                            getString(R.string.members_of_the_group_see_this_folder_in_their_root),
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                        )
                    }
                }
            },
            confirmButton = {
                TextButton({
                    val name = createName.trim()
                    if (name.isNotBlank()) {
                        createDialog = null
                        when (kind) {
                            CreateKind.GROUP -> {
                                val mib = createQuotaMib.toLongOrNull() ?: 1024L
                                runGroupAction("Group created") {
                                    it.groupCreate(name, mib * 1_048_576L)
                                }
                            }
                            CreateKind.GROUP_RENAME -> {
                                val target = createTargetId
                                if (target != null) {
                                    runGroupAction("Group renamed") {
                                        it.groupRename(target, name)
                                    }
                                }
                            }
                            CreateKind.ROW_RENAME -> {
                                val target = createTargetId
                                val r = rows.find { it.id == target }
                                if (r != null) renameRow(r, name)
                            }
                            else -> createRow(kind, name)
                        }
                    }
                }) {
                    Text(
                        if (kind == CreateKind.GROUP_RENAME ||
                            kind == CreateKind.ROW_RENAME
                        ) "Rename" else "Create"
                    )
                }
            },
            dismissButton = {
                TextButton({ createDialog = null }) { Text(getString(R.string.cancel_12)) }
            }
        )
    }

    // --------------------------------------------------------- settings (S5b)

    /** The header's Settings: one overlay at a time, form buffered. */
    private fun openSettings() {
        if (busy) return
        shareFor = null
        shareDialog = null
        preview = null
        rotateConfirm = false
        rowMenu = null
        deleteConfirm = null
        selection = emptySet()
        transfer = null
        trashOpen = false
        trashItems = emptyList()
        purgeConfirm = null
        emptyConfirm = false
        settingsName = myDisplayName
        notice = null
        settingsOpen = true
    }

    private fun closeSettings() {
        settingsOpen = false
        notice = null
    }

    /** One PUT /api/me; the response refreshes every local copy and
     *  `onDone` runs on the UI thread for the side effects. */
    private fun saveMe(
        message: String,
        call: (ApiClient) -> ApiClient.Me,
        onDone: ((ApiClient.Me) -> Unit)? = null
    ) {
        val c = api ?: return
        if (busy) return
        busy = true
        notice = null
        Thread {
            try {
                val updated = call(c)
                runOnUiThread {
                    busy = false
                    myUsername = updated.username
                    autoUnlock = updated.autoUnlock
                    myDisplayName = updated.displayName
                    themeMode = updated.theme.ifEmpty { "system" }
                    onDone?.invoke(updated)
                    notice = message
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = e.message
                }
            }
        }.start()
    }

    private fun saveDisplayName(name: String) =
        // The call lambda explicit: a trailing one would bind to onDone.
        saveMe("Display name saved", { it.updateMe(displayName = name) })

    /** The bars over our window after edge-to-edge: the status strip
     *  always shows the dark window background (the header's colour),
     *  so its icons stay light in every theme; the navigation strip
     *  sits over the content and follows the app's dark state. The old
     *  theme parameter that used to colour the strip is deprecated
     *  (Play's notice) - the appearance is set here instead. */
    private fun applyBarIcons(dark: Boolean) {
        val ctrl = WindowCompat.getInsetsController(window, window.decorView)
        ctrl.isAppearanceLightStatusBars = false
        ctrl.isAppearanceLightNavigationBars = !dark
    }

    /** The current dark state: the theme's own mode, "system" asking
     *  the configuration. */
    private fun isDarkNow(mode: String = themeMode): Boolean =
        mode == "dark" || (mode == "system" &&
            (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
                Configuration.UI_MODE_NIGHT_YES)

    /** The phone's theme is the phone's choice (the web keeps its own
     *  per account, and the server knows only light|dark): three modes
     *  in prefs, "system" never travels. */
    private fun saveTheme(theme: String) {
        prefs.edit().putString("thememode", theme).apply()
        themeMode = theme
        applyBarIcons(isDarkNow(theme))
        notice = getString(R.string.theme_saved)
    }

    /** The upload-encryption switch: remembered like every other
     *  display preference. */
    private fun saveEncryptUploads(on: Boolean) {
        prefs.edit().putBoolean("encrypt_uploads", on).apply()
        encryptUploads = on
        applyLockIndicator()
    }

    /** The header's quiet state line: a padlock, tinted while uploads
     *  are sealed - subtle, not invisible (the field's words). The
     *  state itself is in the tint and the content description. */
    private fun applyLockIndicator() {
        val lock = findViewById<ImageView>(R.id.headerLock) ?: return
        lock.visibility = View.VISIBLE
        if (encryptUploads) {
            lock.setImageResource(R.drawable.ic_lock)
            lock.setColorFilter(android.graphics.Color.parseColor("#5BA4D9"))
            lock.contentDescription = getString(R.string.enc_state_on)
        } else {
            lock.setImageResource(R.drawable.ic_lock_open)
            lock.setColorFilter(android.graphics.Color.parseColor("#8A93A3"))
            lock.contentDescription = getString(R.string.enc_state_off)
        }
    }

    /** The hidden-files preference: the path-bar toggle and the
     *  settings switch write the same state; a flip clears the
     *  selection, rows it held may have just left the view. */
    private fun saveShowHidden(on: Boolean) {
        prefs.edit().putBoolean("showhidden", on).apply()
        showHidden = on
        selection = emptySet()
    }

    /** The web's setAutoUnlock: off deletes the stored blob, on keeps
     *  a fresh one while the session is unlocked - the server flag is
     *  what the next launch reads. */
    private fun setAutoUnlock(enabled: Boolean) = saveMe(
        if (enabled) "Auto-unlock on" else "Auto-unlock off",
        { c -> c.updateMe(autoUnlock = enabled) },
        { updated ->
            if (updated.autoUnlock) {
                packedSession?.let { p ->
                    if (p.size > 40) {
                        val ark = unpackSession(p).ark
                        if (ark.isNotEmpty()) storeDeviceBlob(ark)
                    }
                }
            } else {
                prefs.edit().remove("device.${updated.id}").apply()
            }
        }
    )

    private fun changePassword(current: String, new: String) {
        val c = api ?: return
        if (busy) return
        if (new.length <8) {
            notice = getString(R.string.the_new_password_needs_at_least8_characters)
            return
        }
        busy = true
        notice = null
        Thread {
            try {
                c.changePassword(current, new)
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.password_changed)
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = e.message
                }
            }
        }.start()
    }

    @Composable
    private fun SettingsUi() {
        var current by remember { mutableStateOf("") }
        var fresh by remember { mutableStateOf("") }
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                TextButton({ closeSettings() }) { Text(getString(R.string.u2190_back_8)) }
                Text(
                    getString(R.string.settings),
                    modifier = Modifier.weight(1f),
                    fontWeight = FontWeight.Medium
                )
                if (busy) {
                    CircularProgressIndicator(
                        Modifier.width(16.dp).height(16.dp), strokeWidth = 2.dp
                    )
                }
            }
            notice?.let {
                Text(
                    it,
                    color = MaterialTheme.colorScheme.error,
                    fontSize = 13.sp,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
                )
            }
            Column(
                Modifier.weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp)
            ) {
                Text(getString(R.string.account), fontWeight = FontWeight.SemiBold)
                Text(
                    myUsername,
                    fontSize = 14.sp,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
                )

                Spacer(Modifier.height(20.dp))
                Text(getString(R.string.display_name), fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(4.dp))
                OutlinedTextField(
                    settingsName, { settingsName = it },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(8.dp))
                Button(
                    { saveDisplayName(settingsName.trim()) },
                    enabled = !busy && settingsName.isNotBlank() &&
                        settingsName.trim() != myDisplayName,
                    modifier = Modifier.fillMaxWidth()
                ) { Text(getString(R.string.save_display_name)) }

                Spacer(Modifier.height(20.dp))
                Text(getString(R.string.theme), fontWeight = FontWeight.SemiBold)
                Row {
                    listOf(
                        "system" to getString(R.string.theme_system),
                        "light" to getString(R.string.theme_light),
                        "dark" to getString(R.string.theme_dark)
                    ).forEach { (value, label) ->
                        val active = themeMode == value
                        TextButton({ saveTheme(value) }, enabled = !busy) {
                            Text(
                                label,
                                color = if (active) MaterialTheme.colorScheme.primary
                                else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                                fontWeight = if (active) FontWeight.SemiBold
                                else FontWeight.Normal
                            )
                        }
                    }
                }

                // The whole row toggles, not just the switch's thumb
                // (field report: a pressed switch that answers nothing -
                // the label is the natural target, and it was inert).
                // No busy gate either: a preference read by the next
                // upload is not an in-flight action.
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { saveEncryptUploads(!encryptUploads) }
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            getString(R.string.encrypt_uploads),
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    Switch(
                        checked = encryptUploads,
                        onCheckedChange = { saveEncryptUploads(it) }
                    )
                }

                Spacer(Modifier.height(12.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(getString(R.string.hidden_files), fontWeight = FontWeight.SemiBold)
                        Text(
                            getString(R.string.show_dot_entries_like_env_or_gitignore),
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    Switch(
                        checked = showHidden,
                        onCheckedChange = { saveShowHidden(it) },
                        enabled = !busy
                    )
                }

                Spacer(Modifier.height(20.dp))
                Text(
                    getString(R.string.settings_language),
                    fontWeight = FontWeight.SemiBold
                )
                // Endonyms, static like the web's switcher; an empty code
                // is the system default. The field report: seven buttons
                // in one row are unreachable on a phone - one button
                // naming the current language, the rest a tap behind it.
                val langs = listOf(
                    "" to "System", "en" to "English",
                    "de" to "Deutsch", "fr" to "Fran\u00e7ais",
                    "es" to "Espa\u00f1ol", "it" to "Italiano",
                    "tlh" to "tlhIngan Hol"
                )
                var langOpen by remember { mutableStateOf(false) }
                Box {
                    TextButton({ langOpen = true }, enabled = !busy) {
                        Text(
                            langs.firstOrNull { it.first == langPref }?.second
                                ?: "System"
                        )
                    }
                    DropdownMenu(langOpen, { langOpen = false }) {
                        langs.forEach { (code, label) ->
                            val active = langPref == code
                            DropdownMenuItem(
                                { Text(label) },
                                trailingIcon = {
                                    if (active) {
                                        Icon(Icons.Default.Check, null)
                                    }
                                },
                                onClick = {
                                    applyLangPref(code)
                                    langOpen = false
                                }
                            )
                        }
                    }
                }

                Spacer(Modifier.height(12.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(getString(R.string.unlock_automatically), fontWeight = FontWeight.SemiBold)
                        Text(
                            getString(R.string.opens_this_account_with_the_device_key_on_the_next_launch_th),
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    Switch(
                        checked = autoUnlock,
                        onCheckedChange = { setAutoUnlock(it) },
                        enabled = !busy
                    )
                }

                Spacer(Modifier.height(12.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(getString(R.string.fingerprint_unlock), fontWeight = FontWeight.SemiBold)
                        Text(
                            getString(R.string.open_this_account_with_the_sensor_the_passphrase_pane_stays),
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    Switch(
                        checked = bioUnlock,
                        onCheckedChange = {
                            if (it) startBioEnroll() else disableBioUnlock()
                        },
                        enabled = !busy
                    )
                }

                Spacer(Modifier.height(20.dp))
                Text(getString(R.string.change_password_2), fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(4.dp))
                OutlinedTextField(
                    current, { current = it },
                    label = { Text(getString(R.string.current_password)) },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    fresh, { fresh = it },
                    label = { Text(getString(R.string.new_password_at_least8_characters)) },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(8.dp))
                Button(
                    { changePassword(current, fresh) },
                    enabled = !busy && current.isNotBlank() && fresh.isNotBlank(),
                    modifier = Modifier.fillMaxWidth()
                ) { Text(getString(R.string.change_password)) }
                Spacer(Modifier.height(24.dp))
            }
        }
    }

    // --------------------------------------------------- text editor (S3b+)

    /** The web's markdown extensions, for the pane and the toolbar. */
    private fun isMarkdownName(name: String): Boolean =
        name.substringAfterLast('.', "").lowercase() in setOf("md", "markdown")

    /** The preview's Edit: close whatever else is up and load fresh -
     *  the editor owns its baseline, it never trusts a stale preview. */
    private fun openEditor(row: Row) {
        val c = api ?: return
        if (busy) return
        shareFor = null
        shareDialog = null
        preview = null
        rotateConfirm = false
        rowMenu = null
        deleteConfirm = null
        selection = emptySet()
        transfer = null
        trashOpen = false
        trashItems = emptyList()
        purgeConfirm = null
        emptyConfirm = false
        settingsOpen = false
        createDialog = null
        versionsOpen = false
        versionsFor = null
        versionItems = emptyList()
        deleteVersionConfirm = null
        editorCloseConfirm = false
        editorRow = row
        editorText = TextFieldValue("")
        editorBaseline = ""
        editorMd = isMarkdownName(row.name)
        // Editing first: every open starts in the source, the preview
        // pane is one tap away - never in the way of the first keystroke.
        editorMdPane = false
        editorStatus = "Loading..."
        editorStatusError = false
        editorEncrypted = row.encVersion > 0
        editorEncKey = row.encKey
        notice = null
        busy = true
        Thread {
            try {
                val raw = c.download(row.id)
                if (raw.size > 4_000_000) {
                    throw RuntimeException("Too large to edit (${raw.size / 1_000} KB)")
                }
                val content = if (row.encVersion > 0) decryptBody(c, row, raw) else raw
                val text = String(content, Charsets.UTF_8)
                runOnUiThread {
                    if (editorRow !== row) return@runOnUiThread // closed meanwhile
                    editorBaseline = text
                    editorText = TextFieldValue(text)
                    editorStatus = null
                    busy = false
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    if (editorRow === row) {
                        editorRow = null
                        editorStatus = null
                        notice = getString(R.string.edit_1, e.message)
                    }
                }
            }
        }.start()
    }

    /** PUT the editor's text through the web's save path: reuse the
     *  row's key, promote a plaintext row under a keyed folder
     *  (history=drop, exactly the web's zone write), or write plain.
     *  Every save makes the server pin the old text as a version.
     *  Returns true when the bytes are on their way to the server. */
    private fun saveEditor(closeAfter: Boolean): Boolean {
        val c = api ?: return false
        val row = editorRow ?: return false
        if (busy) return false
        val content = editorText.text
        if (content == editorBaseline) {
            if (closeAfter) closeEditorInternal()
            return true
        }
        busy = true
        editorStatus = "Saving..."
        editorStatusError = false
        Thread {
            var promoted: String? = null
            try {
                val bytes = content.toByteArray(Charsets.UTF_8)
                val rk = rootKey
                val parentKey =
                    if (rk != null) Chain.keyFor(c, rk, row.parentId) else null
                when {
                    editorEncrypted -> {
                        val wk = editorEncKey ?: row.encKey
                            ?: throw RuntimeException("This row carries no key record")
                        val pk = parentKey
                            ?: throw RuntimeException("Locked - unlock first")
                        val contentKey = FxCore.unwrapChild(pk, row.id, wk)
                        val container = FxCore.encryptBytes(row.id, contentKey, bytes)
                        // wk is the row's own enc_key - already base64,
                        // passed straight back like the web's writeText.
                        c.putContent(row.id, container, wk)
                    }
                    parentKey != null -> {
                        // The web's zone write: a plaintext row under a
                        // keyed folder turns to ciphertext here, its
                        // plaintext history going with the plaintext.
                        val fileKey = Chain.randomBytes(32)
                        val newWrapped = FxCore.wrapChild(parentKey, row.id, fileKey)
                        val container = FxCore.encryptBytes(row.id, fileKey, bytes)
                        val reply = c.putContent(
                            row.id, container,
                            java.util.Base64.getEncoder().encodeToString(newWrapped),
                            dropHistory = true
                        )
                        promoted = reply.optJSONObject("entry")?.optString("enc_key")
                            ?.takeIf { it.isNotEmpty() }
                            ?: java.util.Base64.getEncoder().encodeToString(newWrapped)
                    }
                    else -> c.putContent(row.id, bytes, null)
                }
                runOnUiThread {
                    busy = false
                    if (editorRow !== row) return@runOnUiThread
                    if (promoted != null) {
                        editorEncrypted = true
                        editorEncKey = promoted
                    }
                    editorBaseline = content
                    editorStatus = null
                    editorStatusError = false
                    loadTree() // size, modified, and the new version pin
                    if (closeAfter) closeEditorInternal()
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    if (editorRow === row) {
                        // The text stays on screen: a failed save never
                        // closes over unsaved work (the web's rule).
                        editorStatus = "Save failed: ${e.message}"
                        editorStatusError = true
                    }
                }
            }
        }.start()
        return true
    }

    /** Back or the header close: ask first when text changed. */
    private fun requestEditorClose() {
        if (editorText.text != editorBaseline) {
            editorCloseConfirm = true
        } else {
            closeEditorInternal()
        }
    }

    private fun closeEditorInternal() {
        editorRow = null
        editorText = TextFieldValue("")
        editorBaseline = ""
        editorStatus = null
        editorStatusError = false
        editorCloseConfirm = false
        editorMd = false
        editorMdPane = false
        editorEncrypted = false
        editorEncKey = null
        notice = null
    }

    /** Wrap the selection (or the cursor) with markdown markers. */
    private fun wrapEditor(before: String, after: String) {
        val v = editorText
        val text = v.text
        val start = v.selection.min.coerceIn(0, text.length)
        val end = v.selection.max.coerceIn(0, text.length)
        val newText = text.substring(0, start) + before +
            text.substring(start, end) + after + text.substring(end)
        val sel = if (start == end) {
            TextRange(start + before.length, start + before.length)
        } else {
            TextRange(start + before.length, end + before.length)
        }
        editorText = TextFieldValue(newText, selection = sel)
    }

    /** Prefix every line the selection touches (or the cursor's line). */
    private fun prefixEditorLines(prefix: String) {
        val v = editorText
        val text = v.text
        val start = v.selection.min.coerceIn(0, text.length)
        val end = v.selection.max.coerceIn(0, text.length)
        val lineStart = if (start == 0) 0 else text.lastIndexOf('\n', start - 1) + 1
        // A selection ending on a line start does not include that line.
        val regionEnd =
            if (end > start && text[end - 1] == '\n') (end - 1).coerceAtLeast(lineStart)
            else end.coerceAtLeast(lineStart)
        val region = text.substring(lineStart, regionEnd)
        val prefixed = prefix + region.replace("\n", "\n$prefix")
        val newText = text.substring(0, lineStart) + prefixed + text.substring(regionEnd)
        val lineShift = region.count { it == '\n' } + 1
        val newStart = (start + prefix.length).coerceAtMost(newText.length)
        val newEnd = if (start == end) newStart
        else (end + prefix.length * lineShift).coerceAtMost(newText.length)
        editorText = TextFieldValue(newText, selection = TextRange(newStart, newEnd))
    }

    @Composable
    private fun EditorTool(label: String, onClick: () -> Unit) {
        TextButton(onClick, enabled = !busy) {
            Text(label, fontSize = 13.sp, fontWeight = FontWeight.Medium)
        }
    }

    @Composable
    private fun EditorUi(row: Row) {
        val dirty = editorText.text != editorBaseline
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                // The field report: the file name was squeezed between
                // three wordy buttons - back is an arrow, Source/Preview
                // a picture, and the name gets an ellipsis instead of a
                // mid-word clip.
                IconButton({ requestEditorClose() }) {
                    Icon(
                        Icons.AutoMirrored.Filled.ArrowBack,
                        contentDescription = getString(R.string.u2190_back_7),
                        modifier = Modifier.size(20.dp)
                    )
                }
                Text(
                    row.name,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Medium
                )
                if (editorMd) {
                    IconButton(
                        { editorMdPane = !editorMdPane },
                        enabled = !busy
                    ) {
                        Icon(
                            if (editorMdPane) Icons.Default.Code
                            else Icons.Default.Visibility,
                            contentDescription = getString(
                                if (editorMdPane) R.string.editor_source
                                else R.string.editor_preview
                            ),
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
                if (busy) {
                    CircularProgressIndicator(
                        Modifier.width(16.dp).height(16.dp), strokeWidth = 2.dp
                    )
                }
                TextButton(
                    { saveEditor(closeAfter = false) },
                    enabled = !busy && dirty
                ) { Text(getString(R.string.save_2)) }
            }
            // Status (unsaved marker or the save error) and the web's
            // lines/chars meta, on one line to save vertical space.
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                val status = editorStatus ?: if (dirty) "* unsaved" else ""
                Text(
                    status,
                    fontSize = 13.sp,
                    color = if (editorStatusError) {
                        MaterialTheme.colorScheme.error
                    } else {
                        MaterialTheme.colorScheme.onBackground.copy(alpha = 0.7f)
                    },
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                val body = editorText.text
                val lines = if (body.isEmpty()) 1 else body.count { it == '\n' } + 1
                // The field report: the counter grew with the document
                // and crushed the status - it may own at most half the
                // line, and shrinks with it.
                Text(
                    getString(R.string.s_1_lines_u00b7_2_chars, lines, body.length),
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.widthIn(max = 150.dp),
                    color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.55f)
                )
            }
            if (editorMdPane) {
                // The web's pane: mdToHtml into the platform's HTML
                // renderer, links clickable (http(s) only - the port
                // rewrites everything else to "#").
                val src = editorText.text
                val html = remember(src) {
                    if (src.length > 1_000_000) null else Markdown.toHtml(src)
                }
                val color = MaterialTheme.colorScheme.onBackground
                val link = MaterialTheme.colorScheme.primary
                AndroidView(
                    factory = { ctx ->
                        TextView(ctx).apply {
                            movementMethod = LinkMovementMethod.getInstance()
                        }
                    },
                    update = { tv ->
                        tv.textSize = 14f
                        tv.setTextColor(color.toArgb())
                        tv.setLinkTextColor(link.toArgb())
                        tv.text =
                            if (html == null) src
                            else Html.fromHtml(html, Html.FROM_HTML_MODE_COMPACT)
                    },
                    modifier = Modifier.weight(1f).fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 16.dp, vertical = 8.dp)
                )
            } else {
                BasicTextField(
                    value = editorText,
                    onValueChange = { editorText = it },
                    modifier = Modifier.weight(1f).fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 16.dp, vertical = 8.dp),
                    textStyle = TextStyle(
                        fontSize = 14.sp,
                        fontFamily = FontFamily.Monospace,
                        color = MaterialTheme.colorScheme.onBackground
                    ),
                    cursorBrush = SolidColor(MaterialTheme.colorScheme.primary)
                )
            }
            if (editorMd && !editorMdPane) {
                Row(
                    Modifier.fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 4.dp, vertical = 2.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    EditorTool("B") { wrapEditor("**", "**") }
                    EditorTool("I") { wrapEditor("*", "*") }
                    EditorTool("H1") { prefixEditorLines("# ") }
                    EditorTool("H2") { prefixEditorLines("## ") }
                    EditorTool("\u2022") { prefixEditorLines("- ") }
                    EditorTool("1.") { prefixEditorLines("1. ") }
                    EditorTool("[]") { prefixEditorLines("- [ ] ") }
                    EditorTool(">") { prefixEditorLines("> ") }
                    EditorTool("`") { wrapEditor("`", "`") }
                    EditorTool("Link") { wrapEditor("[", "](https://)") }
                }
            }
        }
    }

    /** The editor's leave guard: save, discard, or stay. */
    @Composable
    private fun EditorCloseUi() {
        val name = editorRow?.name ?: "this file"
        AlertDialog(
            onDismissRequest = { editorCloseConfirm = false },
            title = { Text(getString(R.string.unsaved_changes)) },
            text = {
                Column {
                    Text(
                        getString(R.string.save_the_edits_to_1_before_closing, name)
                    )
                    // The field report: three buttons overflow the
                    // dialog's button row - discard joins the content
                    // (red, full width), Save and Cancel stay below.
                    TextButton(
                        {
                            editorCloseConfirm = false
                            closeEditorInternal()
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 8.dp)
                    ) {
                        Text(
                            getString(R.string.discard),
                            color = MaterialTheme.colorScheme.error
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    {
                        editorCloseConfirm = false
                        saveEditor(closeAfter = true)
                    },
                    enabled = !busy
                ) { Text(getString(R.string.save)) }
            },
            dismissButton = {
                TextButton({ editorCloseConfirm = false }) {
                    Text(getString(R.string.cancel_11))
                }
            }
        )
    }

    // ----------------------------------------------------------- versions (S5c)

    /** The row menu's Versions: close whatever else is up and load. */
    private fun openVersions(row: Row) {
        val c = api ?: return
        if (busy) return
        shareFor = null
        shareDialog = null
        preview = null
        rotateConfirm = false
        rowMenu = null
        deleteConfirm = null
        selection = emptySet()
        transfer = null
        trashOpen = false
        trashItems = emptyList()
        purgeConfirm = null
        emptyConfirm = false
        settingsOpen = false
        createDialog = null
        deleteVersionConfirm = null
        versionsFor = row
        notice = null
        versionsOpen = true
        loadVersions(c, row)
    }

    private fun loadVersions(c: ApiClient, row: Row) {
        busy = true
        Thread {
            try {
                val items = c.versions(row.id)
                runOnUiThread {
                    versionItems = items
                    busy = false
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    // A failed reload after an action keeps the view.
                    if (versionItems.isEmpty()) versionsOpen = false
                    notice = getString(R.string.versions_1_2, e.message)
                }
            }
        }.start()
    }

    private fun closeVersions() {
        versionsOpen = false
        versionsFor = null
        versionItems = emptyList()
        deleteVersionConfirm = null
        notice = null
        loadTree() // a restore or delete changed the file behind it
    }

    /** View one kept version through the normal preview machinery; the
     *  versions screen stays underneath (the AppUi order shows the
     *  preview first, Back returns to this list). */
    private fun previewVersion(row: Row, v: ApiClient.Version) =
        loadPreview(row, v.id, v.encVersion)

    private fun doRestoreVersion(row: Row, v: ApiClient.Version) {
        val c = api ?: return
        if (busy) return
        busy = true
        notice = null
        Thread {
            try {
                c.restoreVersion(row.id, v.id)
                runOnUiThread {
                    busy = false
                    loadVersions(c, row)
                    loadTree()
                    notice = getString(R.string.version_restored)
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.restore_failed_1_2, e.message)
                }
            }
        }.start()
    }

    private fun doDeleteVersion(row: Row, v: ApiClient.Version) {
        val c = api ?: return
        if (busy) return
        busy = true
        notice = null
        Thread {
            try {
                c.deleteVersion(row.id, v.id)
                runOnUiThread {
                    busy = false
                    loadVersions(c, row)
                    notice = getString(R.string.version_deleted)
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.delete_version_failed_1, e.message)
                }
            }
        }.start()
    }

    @Composable
    private fun VersionsUi(row: Row) {
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                TextButton({ closeVersions() }) { Text(getString(R.string.u2190_back_6)) }
                Text(
                    getString(R.string.versions_1, row.name),
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Medium
                )
                if (busy) {
                    CircularProgressIndicator(
                        Modifier.width(16.dp).height(16.dp), strokeWidth = 2.dp
                    )
                }
            }
            notice?.let {
                Text(
                    it,
                    color = MaterialTheme.colorScheme.error,
                    fontSize = 13.sp,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
                )
            }
            if (!busy && versionItems.isEmpty()) {
                Text(
                    getString(R.string.no_versions_yet_they_appear_with_every_save_of_this_file),
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 24.dp)
                )
            }
            LazyColumn(Modifier.weight(1f)) {
                items(versionItems, key = { it.id }) { v ->
                    // The field report: the date ran two columns wide
                    // while the options squeezed behind it. The date has
                    // the line to itself now and the options sit under
                    // it as pictograms (the toolbar's lesson).
                    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp)) {
                        Text(
                            getString(R.string.s_1_u00b7_2, formatDate(v.createdAt), formatSize(v.size)),
                            fontSize = 14.sp
                        )
                        if (v.encVersion > 0) {
                            Text(
                                getString(R.string.encrypted),
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.55f)
                            )
                        }
                        Row(
                            Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Spacer(Modifier.weight(1f))
                            IconButton(
                                { previewVersion(row, v) },
                                enabled = !busy
                            ) {
                                Icon(
                                    Icons.Default.Visibility,
                                    contentDescription = getString(R.string.view),
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                            IconButton(
                                { doRestoreVersion(row, v) },
                                enabled = !busy
                            ) {
                                Icon(
                                    Icons.AutoMirrored.Filled.Undo,
                                    contentDescription = getString(R.string.restore_2),
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                            IconButton(
                                { deleteVersionConfirm = v },
                                enabled = !busy
                            ) {
                                Icon(
                                    Icons.Default.Delete,
                                    contentDescription = getString(R.string.delete_3),
                                    tint = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    /** One kept version gone for good - the current file stays. */
    @Composable
    private fun DeleteVersionUi(row: Row, v: ApiClient.Version) {
        AlertDialog(
            onDismissRequest = { deleteVersionConfirm = null },
            title = { Text(getString(R.string.delete_this_version)) },
            text = {
                Text(
                    getString(R.string.the_version_from_1_disappears_for_good_the_current_file_and, formatDate(v.createdAt))
                )
            },
            confirmButton = {
                TextButton({
                    deleteVersionConfirm = null
                    doDeleteVersion(row, v)
                }) { Text(getString(R.string.delete_version), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = {
                TextButton({ deleteVersionConfirm = null }) { Text(getString(R.string.cancel_10)) }
            }
        )
    }

    // -------------------------------------------------------------- trash (S5a)

    /** The header's Trash: close whatever else is up and load. */
    private fun openTrash() {
        val c = api ?: return
        if (busy) return
        shareFor = null
        shareDialog = null
        preview = null
        rotateConfirm = false
        rowMenu = null
        deleteConfirm = null
        selection = emptySet()
        transfer = null
        trashOpen = true
        busy = true
        notice = null
        loadTrash(c)
    }

    private fun loadTrash(c: ApiClient) {
        busy = true
        Thread {
            try {
                val items = c.trashList().toMutableList()
                // Names at rest in the trash too (the web's single-row
                // decryptName path): what does not open keeps a marker.
                val rk = rootKey
                if (rk != null) {
                    for (i in items.indices) {
                        val t = items[i]
                        if (t.row.nameEnc != 0) {
                            items[i] = t.copy(
                                row = t.row.copy(name = Chain.decryptName(c, rk, t.row))
                            )
                        }
                    }
                }
                runOnUiThread {
                    trashItems = items
                    busy = false
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    // An initial load that fails leaves the view; a
                    // reload after an action keeps what is on screen.
                    if (trashItems.isEmpty()) trashOpen = false
                    notice = getString(R.string.trash_1, e.message)
                }
            }
        }.start()
    }

    private fun closeTrash() {
        trashOpen = false
        trashItems = emptyList()
        purgeConfirm = null
        emptyConfirm = false
        notice = null
        loadTree() // restores and purges changed what is behind
    }

    // ------------------------------------------------------- folder sync

    private fun openSync() {
        if (busy || syncPickingTarget) return
        syncRules = SyncStore.load(filesDir)
        syncOpen = true
    }

    private fun closeSync() {
        syncOpen = false
        syncDetails = null
        notice = null
    }

    /** Back out of the destination pick: the draft source goes too -
     *  an unpicked half pair is no rule. */
    private fun cancelSyncTargetPick() {
        syncPickingTarget = false
        syncDraftTree = null
        syncOpen = true
    }

    /** The destination moment: the folder the list stands in becomes
     *  the target and the rule exists. The pick runs in the file list
     *  (the move/copy flow's picker), so "Home" is a target too. */
    private fun confirmSyncTargetPick() {
        val tree = syncDraftTree
        syncPickingTarget = false
        if (tree == null) {
            syncOpen = true
            return
        }
        val rules = SyncStore.load(filesDir)
        rules.add(
            SyncRule(
                id = System.currentTimeMillis(),
                treeUri = tree,
                sourceLabel = syncDraftName.ifBlank { "Folder" },
                targetId = parent,
                targetLabel = crumbs.lastOrNull()?.name ?: "Home"
            )
        )
        SyncStore.save(filesDir, rules)
        syncRules = rules
        syncDraftTree = null
        syncOpen = true
        notice = null
    }

    /** Run rules in one background pass: the screen's live line comes
     *  per file, each verdict lands on its rule, and the engine's lock
     *  keeps the periodic worker from walking the same tree at once. */
    private fun runSyncRules(rules: List<SyncRule>) {
        val c = api ?: return
        if (rules.isEmpty() || syncRunningId != null) return
        val rk = rootKey
        val resolver = contentResolver
        val dir = filesDir
        Thread {
            for (rule in rules) {
                runOnUiThread {
                    syncRunningId = rule.id
                    syncLine = null
                }
                try {
                    val report = SyncEngine.runRule(
                        c, rk, rule, resolver, dir, encryptUploads
                    ) { line ->
                        runOnUiThread { syncLine = line }
                    }
                    rule.lastRunAt = System.currentTimeMillis()
                    rule.lastResult = report.summary()
                    rule.lastError = report.error
                    rule.lastDetails =
                        if (report.failures.isNotEmpty()) report.details() else null
                } catch (e: Throwable) {
                    rule.lastError = e.message ?: "Sync failed"
                }
                SyncStore.save(dir, SyncStore.load(dir).map { old ->
                    if (old.id == rule.id) rule else old
                })
                val snapshot = SyncStore.load(dir)
                runOnUiThread { syncRules = snapshot }
            }
            runOnUiThread {
                syncRunningId = null
                syncLine = null
            }
        }.start()
    }

    /** The spec's silent catch-up on app open: once per session, off
     *  the screen - the rules' own verdicts are the status. */
    private fun scheduleCatchUp() {
        if (syncCatchUpDone) return
        syncCatchUpDone = true
        val rules = SyncStore.load(filesDir).filter { it.enabled }
        if (rules.isNotEmpty()) runSyncRules(rules)
    }

    // ----------------------------------------------------------- help (web parity)

    /** About: the server's version, fetched once per open - the
     *  endpoint is unauthenticated, the app just needs its number. */
    private fun openAbout() {
        aboutOpen = true
        aboutServer = null
        val c = api ?: return
        Thread {
            val v = try {
                val reply = c.get("/api/version")
                if (reply.code == 200) {
                    JSONObject(reply.body).optString("version", "")
                } else ""
            } catch (e: Throwable) {
                ""
            }
            if (v.isNotEmpty()) runOnUiThread { aboutServer = v }
        }.start()
    }

    /** The web's user dropdown, on the header's name: settings, help,
     *  sign out - the app has no admin dialog, that stays web. */
    private fun showUserMenu(anchor: View) {
        // The field report: this menu was English in every language -
        // every entry takes its string now (the settings, groups, help
        // and about resources existed all along).
        val popup = PopupMenu(this, anchor)
        popup.menu.add(getString(R.string.settings)).setOnMenuItemClickListener {
            openSettings()
            true
        }
        if (myIsAdmin) {
            popup.menu.add(getString(R.string.groups)).setOnMenuItemClickListener {
                openGroups()
                true
            }
        }
        popup.menu.add(getString(R.string.help)).setOnMenuItemClickListener {
            openHelp()
            true
        }
        popup.menu.add(getString(R.string.folder_sync)).setOnMenuItemClickListener {
            openSync()
            true
        }
        popup.menu.add(getString(R.string.about_fxcloud)).setOnMenuItemClickListener {
            openAbout()
            true
        }
        popup.menu.add(getString(R.string.nav_feedback)).setOnMenuItemClickListener {
            feedbackOpen = true
            true
        }
        popup.menu.add(getString(R.string.sign_out)).setOnMenuItemClickListener {
            logout()
            true
        }
        popup.show()
    }

    /** Help -> the server's guide in-app: the same /help page the web
     *  opens, in the reader's language (the route takes ?lang=). */
    private fun openHelp() {
        if (busy) return
        shareFor = null
        shareDialog = null
        preview = null
        rotateConfirm = false
        rowMenu = null
        deleteConfirm = null
        selection = emptySet()
        transfer = null
        trashOpen = false
        trashItems = emptyList()
        purgeConfirm = null
        emptyConfirm = false
        settingsOpen = false
        closeEditorInternal()
        versionsOpen = false
        versionsFor = null
        versionItems = emptyList()
        deleteVersionConfirm = null
        val stored = prefs.getString("base", "") ?: ""
        val base = if (stored.isEmpty()) DEFAULT_SERVER
        else ApiClient.normalizeBaseUrl(stored)
        val lang = if (Locale.getDefault().language == "de") "de" else "en"
        helpUrl = "$base/help?lang=$lang"
        notice = null
        helpOpen = true
    }

    private fun closeHelp() {
        helpOpen = false
        helpUrl = ""
        helpWeb = null
        notice = null
    }

    /** The guide's own back stack first, then the overlay. */
    private fun leaveHelp() {
        val web = helpWeb
        if (web != null && web.canGoBack()) {
            web.goBack()
        } else {
            closeHelp()
        }
    }

    @Composable
    private fun HelpUi() {
        val url = helpUrl
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                TextButton({ leaveHelp() }) { Text(getString(R.string.u2190_back_5)) }
                Text(
                    getString(R.string.help),
                    modifier = Modifier.weight(1f),
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Medium
                )
            }
            AndroidView(
                factory = { ctx ->
                    WebView(ctx).apply {
                        // The guide ships without scripts (ui.rs), so the
                        // view does not need them either - and with them
                        // off it cannot run anything the page contains.
                        settings.javaScriptEnabled = false
                        settings.domStorageEnabled = false
                        settings.allowFileAccess = false
                        settings.allowContentAccess = false
                        helpWeb = this
                        loadUrl(url)
                    }
                },
                update = { },
                onRelease = { w ->
                    if (helpWeb === w) helpWeb = null
                    w.destroy()
                },
                modifier = Modifier.weight(1f).fillMaxWidth()
            )
        }
    }

    private fun restoreTrashed(item: ApiClient.Trashed) {
        val c = api ?: return
        if (busy) return
        busy = true
        Thread {
            try {
                c.restoreTrash(item.row.id)
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.restored_1, item.row.name)
                    loadTrash(c)
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.restore_failed_1, e.message)
                }
            }
        }.start()
    }

    /** Called from the purge confirmation. */
    private fun purgeTrashed(item: ApiClient.Trashed) {
        val c = api ?: return
        if (busy) return
        busy = true
        Thread {
            try {
                c.purgeTrash(item.row.id)
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.deleted_1_for_good, item.row.name)
                    loadTrash(c)
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.purge_failed_1, e.message)
                }
            }
        }.start()
    }

    /** Called from the empty confirmation. */
    private fun emptyTrashNow() {
        val c = api ?: return
        if (busy) return
        busy = true
        Thread {
            try {
                c.emptyTrash()
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.trash_emptied)
                    loadTrash(c)
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.empty_failed_1, e.message)
                }
            }
        }.start()
    }

    /** Millis -> "2026-11-29 14:03" in the reader's zone (a local run
     *  stamp, not a server ISO string like formatDate's). */
    private fun formatMillis(at: Long): String =
        java.text.SimpleDateFormat("yyyy-MM-dd HH:mm", java.util.Locale.getDefault())
            .format(java.util.Date(at))

    /** The day a photo belongs to, in the reader's timezone - the
     *  timeline's grouping key and heading (the server stamps UTC). */
    private fun localDayOf(iso: String?): String {
        val s = iso ?: return ""
        return try {
            val cut = s.trimEnd('Z').take(19)
            val utc = java.text.SimpleDateFormat(
                "yyyy-MM-dd'T'HH:mm:ss", java.util.Locale.US
            )
            utc.timeZone = java.util.TimeZone.getTimeZone("UTC")
            val d = utc.parse(cut) ?: return s.take(10)
            java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.getDefault())
                .format(d)
        } catch (e: Throwable) {
            s.take(10)
        }
    }

    /** The day a tile belongs to in the timeline: the media's own
     *  capture date when it has one (EXIF - the camera's wall time, so
     *  its date part exactly as recorded, no zone conversion), else the
     *  server stamp's local day. */
    private fun timelineDayOf(row: Row): String =
        row.takenAt?.takeIf { it.length >= 10 }?.substring(0, 10) ?: localDayOf(row.modifiedAt)

    /** ISO timestamp -> "2026-11-20 09:15" (UTC as stored). */
    private fun formatDate(iso: String): String =
        if (iso.length >= 16) iso.replace('T', ' ').take(16) else iso

    @Composable
    private fun TrashUi() {
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                TextButton({ closeTrash() }) { Text(getString(R.string.u2190_back_4)) }
                Text(
                    getString(R.string.trash),
                    modifier = Modifier.weight(1f),
                    fontWeight = FontWeight.Medium
                )
                TextButton(
                    { emptyConfirm = true },
                    enabled = !busy && trashItems.isNotEmpty()
                ) { Text(getString(R.string.empty_2), color = MaterialTheme.colorScheme.error) }
                if (busy) {
                    CircularProgressIndicator(
                        Modifier.width(16.dp).height(16.dp), strokeWidth = 2.dp
                    )
                }
            }
            notice?.let {
                Text(
                    it,
                    color = MaterialTheme.colorScheme.error,
                    fontSize = 13.sp,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
                )
            }
            // The trash goes through the same dot-filter as the tree
            // (the web shares one renderRows for both views).
            val visibleTrash =
                if (showHidden) trashItems
                else trashItems.filter { !it.row.name.startsWith(".") }
            if (!busy && visibleTrash.isEmpty()) {
                Text(
                    if (trashItems.isNotEmpty()) {
                        "Everything here is hidden - tap Hidden to see it"
                    } else {
                        "The trash is empty"
                    },
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 24.dp)
                )
            }
            LazyColumn(Modifier.weight(1f)) {
                items(visibleTrash, key = { it.row.id }) { t ->
                    // The field report: the date ran two columns wide
                    // while the buttons squeezed behind it. The dates
                    // get the line to themselves; restore and purge sit
                    // under them as pictograms - the versions screen's
                    // layout, learned twice.
                    Column(
                        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                t.row.name,
                                maxLines = 2,
                                fontSize = 15.sp,
                                modifier = Modifier.weight(1f)
                            )
                            if (t.row.encVersion > 0 || t.row.encKey != null) {
                                // The web's .enc-mark, same rule as the list.
                                Text(
                                    "\uD83D\uDD12",
                                    fontSize = 13.sp,
                                    modifier = Modifier
                                        .padding(start = 6.dp)
                                        .semantics {
                                            contentDescription =
                                                getString(R.string.encrypted)
                                        }
                                )
                            }
                        }
                        val dates = buildString {
                            if (t.deletedAt.isNotEmpty()) {
                                append("deleted ")
                                append(formatDate(t.deletedAt))
                            }
                            if (t.purgeAt.isNotEmpty()) {
                                append(" \u00b7 purges ")
                                append(formatDate(t.purgeAt))
                            }
                        }
                        Text(
                            dates,
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                        )
                        Row(
                            Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Spacer(Modifier.weight(1f))
                            IconButton({ restoreTrashed(t) }, enabled = !busy) {
                                Icon(
                                    Icons.AutoMirrored.Filled.Undo,
                                    contentDescription = getString(R.string.restore),
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                            IconButton({ purgeConfirm = t }, enabled = !busy) {
                                Icon(
                                    Icons.Default.Delete,
                                    contentDescription = getString(R.string.purge),
                                    tint = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    /** The confirmation before a purge: this one does not come back. */
    @Composable
    private fun PurgeUi(item: ApiClient.Trashed) {
        AlertDialog(
            onDismissRequest = { purgeConfirm = null },
            title = { Text(getString(R.string.delete_for_good)) },
            text = {
                Text(
                    getString(R.string.s_1_is_gone_permanently_the_trash_is_its_last_stop_and_a_pur, item.row.name)
                )
            },
            confirmButton = {
                TextButton({
                    purgeConfirm = null
                    purgeTrashed(item)
                }) { Text(getString(R.string.delete_forever), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = {
                TextButton({ purgeConfirm = null }) { Text(getString(R.string.cancel_9)) }
            }
        )
    }

    /** The confirmation for the whole trash. */
    @Composable
    private fun EmptyTrashUi() {
        AlertDialog(
            onDismissRequest = { emptyConfirm = false },
            title = { Text(getString(R.string.empty_the_trash)) },
            text = {
                Text(
                    getString(R.string.all_1_entries_are_deleted_for_good_this_cannot_be_undone, trashItems.size)
                )
            },
            confirmButton = {
                TextButton({
                    emptyConfirm = false
                    emptyTrashNow()
                }) { Text(getString(R.string.empty), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = {
                TextButton({ emptyConfirm = false }) { Text(getString(R.string.cancel_8)) }
            }
        )
    }

    // ------------------------------------------------- device unlock (S4b)

    /** Keep the device blob after an unlock while the switch is on:
     *  {v:1, deviceKeyEnc, wrappedArk} in prefs - the web's
     *  device_unlock entry, with the device key in the Keystore.
     *  Best effort: no blob just means the pane next time. */
    private fun storeDeviceBlob(ark: ByteArray) {
        try {
            val id = myId
            if (id == -1L) return
            val deviceKey = Chain.randomBytes(32)
            val sealed = DeviceUnlock.seal(id, deviceKey) ?: return
            val wrapped = java.util.Base64.getEncoder().encodeToString(
                FxCore.wrap(deviceKey, ark, DEVICE_AAD)
            )
            val blob = JSONObject()
                .put("v", 1)
                .put("deviceKeyEnc", sealed)
                .put("wrappedArk", wrapped)
            prefs.edit().putString("device.$id", blob.toString()).apply()
        } catch (e: Throwable) {
            // no storage that works: no auto-unlock, pane stays
        }
    }

    /** Open the stored blob: Keystore, unwrap with the device AAD,
     *  sessionFromArk, share envelopes - or null on anything stale or
     *  tampered, so the passphrase pane stays the fallback exactly
     *  like the web's adoptDeviceUnlock. */
    private fun tryAdoptDevice(c: ApiClient, keys: String, userId: Long): ByteArray? {
        return try {
            val raw = prefs.getString("device.$userId", null) ?: return null
            val blob = JSONObject(raw)
            if (blob.optInt("v", 0) != 1) return null
            val deviceKey =
                DeviceUnlock.open(userId, blob.getString("deviceKeyEnc")) ?: return null
            val ark = FxCore.unwrap(deviceKey, blob.getString("wrappedArk"), DEVICE_AAD)
            val packed = FxCore.sessionFromArk(keys, ark)
            if (myUsername.isNotEmpty()) {
                Chain.openShares(c, myUsername, unpackSession(packed).pkcs8)
            }
            packed
        } catch (e: Throwable) {
            null
        }
    }

    // ------------------------------------------- fingerprint unlock

    /** One biometric question; `onDone` runs on success only. */
    private fun askBiometric(title: String, onDone: () -> Unit) {
        val manager = BiometricManager.from(this)
        if (manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) !=
            BiometricManager.BIOMETRIC_SUCCESS
        ) {
            notice = getString(R.string.no_fingerprint_enrolled_on_this_device)
            return
        }
        val prompt = BiometricPrompt(
            this,
            ContextCompat.getMainExecutor(this),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(
                    result: BiometricPrompt.AuthenticationResult
                ) {
                    onDone()
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    // A cancel is the user changing their mind, not an
                    // error worth a red line.
                    if (errorCode == BiometricPrompt.ERROR_USER_CANCELED ||
                        errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON
                    ) return
                    runOnUiThread { notice = errString.toString() }
                }
            }
        )
        prompt.authenticate(
            BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setNegativeButtonText("Cancel")
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                .build()
        )
    }

    /** The fingerprint twin of storeDeviceBlob: the same {v:1,
     *  deviceKeyEnc, wrappedArk} shape under `biodevice.<id>`, the
     *  device key sealed by the biometric-bound Keystore key. */
    private fun storeBioBlob(ark: ByteArray): Boolean {
        return try {
            val id = myId
            if (id == -1L) return false
            val deviceKey = Chain.randomBytes(32)
            val sealed = BioUnlock.seal(id, deviceKey) ?: return false
            val wrapped = java.util.Base64.getEncoder().encodeToString(
                FxCore.wrap(deviceKey, ark, DEVICE_AAD)
            )
            val blob = JSONObject()
                .put("v", 1)
                .put("deviceKeyEnc", sealed)
                .put("wrappedArk", wrapped)
            prefs.edit().putString("biodevice.$id", blob.toString()).apply()
            true
        } catch (e: Throwable) {
            false
        }
    }

    /** The fingerprint gate's adoption: the blob the settings switch
     *  stored, opened after a successful prompt - same shape and
     *  downstream as tryAdoptDevice (openShares included). */
    private fun tryAdoptBio(c: ApiClient, keys: String, userId: Long): ByteArray? {
        return try {
            val raw = prefs.getString("biodevice.$userId", null) ?: return null
            val blob = JSONObject(raw)
            if (blob.optInt("v", 0) != 1) return null
            val deviceKey =
                BioUnlock.open(userId, blob.getString("deviceKeyEnc")) ?: return null
            val ark = FxCore.unwrap(deviceKey, blob.getString("wrappedArk"), DEVICE_AAD)
            val packed = FxCore.sessionFromArk(keys, ark)
            if (myUsername.isNotEmpty()) {
                Chain.openShares(c, myUsername, unpackSession(packed).pkcs8)
            }
            packed
        } catch (e: Throwable) {
            null
        }
    }

    /** One fingerprint question -> the session, exactly like the
     *  silent device blob adopts it. A blob the sensor can no longer
     *  open (new fingerprints enrolled since) is dropped: the
     *  passphrase pane is the answer, not a retry loop. */
    private fun bioUnlockSession() {
        val c = api ?: return
        val material = keysJson ?: return
        if (busy) return
        busy = true
        notice = null
        Thread {
            val packed = tryAdoptBio(c, material, myId)
            runOnUiThread {
                if (packed == null) {
                    prefs.edit().remove("biodevice.$myId").apply()
                    bioUnlock = false
                    busy = false
                    notice = getString(R.string.fingerprint_unlock_unavailable_unlock_with_your_passphrase_o)
                } else {
                    packedSession = packed
                    rootKey = unpackSession(packed).root
                    busy = false
                    step = Step.FILES
                    loadTree()
                }
            }
        }.start()
    }

    /** Settings -> fingerprint on: one prompt, then the ARK sealed
     *  under the biometric key (auto-unlock's shape, the sensor as
     *  the gate). */
    private fun startBioEnroll() {
        val packed = packedSession
        if (packed == null || packed.size <= 40) {
            notice = getString(R.string.unlock_once_with_your_passphrase_first)
            return
        }
        askBiometric("Enable fingerprint unlock") {
            Thread {
                val ark = unpackSession(packed).ark
                val ok = ark.isNotEmpty() && storeBioBlob(ark)
                runOnUiThread {
                    if (ok) {
                        bioUnlock = true
                        notice = getString(R.string.fingerprint_unlock_on)
                    } else {
                        notice = getString(R.string.could_not_store_the_fingerprint_secret)
                    }
                }
            }.start()
        }
    }

    private fun disableBioUnlock() {
        prefs.edit().remove("biodevice.$myId").apply()
        bioUnlock = false
        notice = getString(R.string.fingerprint_unlock_off)
    }

    /** The pane's gate: a stored blob and a sensor that
     *  authenticates right now. */
    private fun bioAvailable(): Boolean {
        if (myId == -1L) return false
        if (prefs.getString("biodevice.$myId", null) == null) return false
        return BiometricManager.from(this)
            .canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) ==
            BiometricManager.BIOMETRIC_SUCCESS
    }

    // ------------------------------------------------------ groups (admin)

    /** The user menu's "Manage groups" (is_admin only): close
     *  whatever else is up and load the cards. */
    private fun openGroups() {
        val c = api ?: return
        if (busy) return
        shareFor = null
        shareDialog = null
        preview = null
        rotateConfirm = false
        rowMenu = null
        deleteConfirm = null
        selection = emptySet()
        transfer = null
        trashOpen = false
        trashItems = emptyList()
        purgeConfirm = null
        emptyConfirm = false
        settingsOpen = false
        closeEditorInternal()
        versionsOpen = false
        versionsFor = null
        versionItems = emptyList()
        deleteVersionConfirm = null
        helpOpen = false
        helpUrl = ""
        helpWeb = null
        deleteGroupConfirm = null
        notice = null
        groupsOpen = true
        loadGroups(c)
    }

    private fun loadGroups(c: ApiClient) {
        busy = true
        Thread {
            try {
                val items = c.groupList()
                // The member picker's accounts; a failed user list
                // must not take the group cards down with it.
                val users = try { c.userList() } catch (e: Throwable) { null }
                runOnUiThread {
                    groupItems = items
                    if (users != null) groupUsers = users
                    busy = false
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    // Only a failure closes the overlay; an empty list
                    // is a valid state - the admin came here to create
                    // the first group.
                    if (groupItems.isEmpty()) groupsOpen = false
                    notice = getString(R.string.groups_1, e.message)
                }
            }
        }.start()
    }

    private fun closeGroups() {
        groupsOpen = false
        groupItems = emptyList()
        deleteGroupConfirm = null
        notice = null
    }

    /** One mutation, then the cards reload - the web's rhythm. */
    private fun runGroupAction(message: String, call: (ApiClient) -> Unit) {
        val c = api ?: return
        if (busy) return
        busy = true
        notice = null
        Thread {
            try {
                call(c)
                val groups = try { c.myGroups() } catch (e: Throwable) { null }
                runOnUiThread {
                    busy = false
                    if (groups != null) myGroups = groups
                    loadGroups(c)
                    notice = message
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = e.message ?: "Failed"
                }
            }
        }.start()
    }

    /** GET /api/groups for the group-folder picker; a failed read
     *  keeps the list we have (the menu then offers no group entry
     *  rather than a wrong one). */
    private fun refreshMyGroups() {
        val c = api ?: return
        Thread {
            val list = try { c.myGroups() } catch (e: Throwable) { null } ?: return@Thread
            runOnUiThread { myGroups = list }
        }.start()
    }

    @Composable
    private fun GroupsUi() {
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                TextButton({ closeGroups() }) { Text(getString(R.string.u2190_back_3)) }
                Text(
                    getString(R.string.groups),
                    modifier = Modifier.weight(1f),
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Medium
                )
                TextButton(
                    {
                        createName = ""
                        createQuotaMib = "1024"
                        createDialog = CreateKind.GROUP
                    },
                    enabled = !busy
                ) { Text(getString(R.string.new_k)) }
                if (busy) {
                    CircularProgressIndicator(
                        Modifier.width(16.dp).height(16.dp), strokeWidth = 2.dp
                    )
                }
            }
            notice?.let {
                Text(
                    it,
                    color = MaterialTheme.colorScheme.error,
                    fontSize = 13.sp,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
                )
            }
            if (!busy && groupItems.isEmpty()) {
                Text(
                    getString(R.string.no_groups_yet_create_one_with_new),
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 24.dp)
                )
            }
            LazyColumn(Modifier.weight(1f)) {
                items(groupItems, key = { it.id }) { g ->
                    GroupCard(g)
                }
            }
        }
    }

    /** One card per group, mirroring the web's: name against the
     *  quota, the members with their roles, and the actions. */
    @Composable
    private fun GroupCard(g: ApiClient.GroupInfo) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 5.dp)
                .background(
                    MaterialTheme.colorScheme.onSurface.copy(alpha = 0.045f),
                    RoundedCornerShape(10.dp)
                )
                .padding(12.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                // A long group name may not wrap the quota away
                // (the field report): one line, then ellipsis.
                Text(
                    g.name,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 15.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                Text(
                    getString(R.string.s_1_2, formatSize(g.usedBytes), formatSize(g.quotaBytes)),
                    fontSize = 12.sp,
                    maxLines = 1,
                    modifier = Modifier.padding(start = 8.dp),
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f)
                )
            }
            if (g.createdByName != null) {
                Text(
                    getString(R.string.by_1, g.createdByName),
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.5f)
                )
            }
            Spacer(Modifier.height(6.dp))
            if (g.members.isEmpty()) {
                Text(
                    getString(R.string.no_members_yet),
                    fontSize = 13.sp,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.55f)
                )
            }
            g.members.forEach { m ->
                Row(
                    Modifier.fillMaxWidth().padding(vertical = 2.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            m.displayName.ifBlank { m.username },
                            fontSize = 14.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        if (m.displayName.isNotBlank()) {
                            Text(
                                m.username,
                                fontSize = 12.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.5f)
                            )
                        }
                    }
                    // The field report: role label + wordy make-* button +
                    // x squeezed name and email into a sliver. The role
                    // says itself in a dropdown (Manager/Member, direct)
                    // and the removal is a picture.
                    var roleOpen by remember(m.userId) { mutableStateOf(false) }
                    Box {
                        TextButton({ roleOpen = true }, enabled = !busy) {
                            Text(
                                if (m.role == 1L) "Manager" else "Member",
                                fontSize = 12.sp,
                                color = if (m.role == 1L) MaterialTheme.colorScheme.primary
                                else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                                fontWeight = if (m.role == 1L) FontWeight.SemiBold
                                else FontWeight.Normal
                            )
                        }
                        DropdownMenu(roleOpen, { roleOpen = false }) {
                            DropdownMenuItem(
                                { Text("Manager") },
                                onClick = {
                                    roleOpen = false
                                    runGroupAction("Role updated") {
                                        it.groupSetRole(g.id, m.userId, 1L)
                                    }
                                }
                            )
                            DropdownMenuItem(
                                { Text("Member") },
                                onClick = {
                                    roleOpen = false
                                    runGroupAction("Role updated") {
                                        it.groupSetRole(g.id, m.userId, 0L)
                                    }
                                }
                            )
                        }
                    }
                    IconButton(
                        {
                            runGroupAction("Member removed") {
                                it.groupRemoveMember(g.id, m.userId)
                            }
                        },
                        enabled = !busy
                    ) {
                        Icon(
                            Icons.Default.Close,
                            contentDescription = getString(R.string.u2715_2),
                            tint = MaterialTheme.colorScheme.error,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            }
            // Add a member from the picker - the admin user list (self
            // included), active accounts only and the current members
            // filtered out; same server contract ({username, role:0}).
            var picked by remember(g.id) { mutableStateOf<String?>(null) }
            val candidates = groupUsers.filter { u ->
                u.active && g.members.none { it.username == u.username }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                var open by remember(g.id) { mutableStateOf(false) }
                Box(Modifier.weight(1f)) {
                    TextButton(
                        { open = true },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        // A long username may not push "Hinzufügen"
                        // (the field report) - one line, ellipsized.
                        Text(
                            picked ?: "Pick a user",
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    DropdownMenu(open, { open = false }) {
                        if (candidates.isEmpty()) {
                            DropdownMenuItem(
                                { Text(getString(R.string.no_one_left_to_add)) },
                                onClick = { open = false }
                            )
                        }
                        candidates.forEach { u ->
                            DropdownMenuItem(
                                {
                                    Column {
                                        Text(
                                            if (u.displayName.isNotBlank() &&
                                                u.displayName != u.username
                                            ) "${u.username} (${u.displayName})"
                                            else u.username
                                        )
                                        // The address a reset mail would go to,
                                        // and whether it is confirmed (only a
                                        // confirmed one recovers) - the question
                                        // "why did no mail arrive" starts here.
                                        if (u.email.isNotBlank()) {
                                            Text(
                                                if (u.emailVerified) u.email
                                                else "${u.email} - " +
                                                    getString(R.string.email_unverified),
                                                fontSize = 12.sp,
                                                color = MaterialTheme.colorScheme
                                                    .onSurface.copy(alpha = 0.6f)
                                            )
                                        }
                                    }
                                },
                                onClick = {
                                    picked = u.username
                                    open = false
                                }
                            )
                        }
                    }
                }
                TextButton(
                    {
                        picked?.let { n ->
                            picked = null
                            runGroupAction("Member added") {
                                it.groupAddMember(g.id, n, 0)
                            }
                        }
                    },
                    enabled = !busy && picked != null
                ) { Text(getString(R.string.add)) }
            }
            // The quota the web's way: MiB in, bytes out.
            var newQuota by remember(g.quotaBytes) {
                mutableStateOf((g.quotaBytes / 1_048_576L).toString())
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    newQuota, { newQuota = it },
                    label = { Text(getString(R.string.quota_mib)) },
                    singleLine = true,
                    modifier = Modifier.weight(1f)
                )
                TextButton(
                    {
                        val mib = newQuota.toLongOrNull()
                        if (mib != null && mib >= 0) {
                            runGroupAction("Quota set") {
                                it.groupSetQuota(g.id, mib * 1_048_576L)
                            }
                        } else {
                            notice = getString(R.string.quota_must_be_a_non_negative_number_of_mib)
                        }
                    },
                    enabled = !busy
                ) { Text(getString(R.string.set_k)) }
            }
            Spacer(Modifier.height(4.dp))
            Row {
                TextButton(
                    {
                        createTargetId = g.id
                        createName = g.name
                        createDialog = CreateKind.GROUP_RENAME
                    },
                    enabled = !busy
                ) { Text(getString(R.string.rename)) }
                TextButton({ deleteGroupConfirm = g }, enabled = !busy) {
                    Text(getString(R.string.delete_2), color = MaterialTheme.colorScheme.error)
                }
            }
        }
    }

    /** One group gone for good - the server's409 (members or files
     *  still there) comes back as the notice, verbatim. */
    @Composable
    private fun DeleteGroupUi(g: ApiClient.GroupInfo) {
        AlertDialog(
            onDismissRequest = { deleteGroupConfirm = null },
            title = { Text(getString(R.string.delete_group)) },
            text = {
                Text(
                    getString(R.string.s_1_is_deleted_only_when_it_is_empty_the_server_refuses_whil, g.name)
                )
            },
            confirmButton = {
                TextButton({
                    deleteGroupConfirm = null
                    runGroupAction("Group deleted") { it.groupDelete(g.id) }
                }) { Text(getString(R.string.delete), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = {
                TextButton({ deleteGroupConfirm = null }) { Text(getString(R.string.cancel_7)) }
            }
        )
    }

    // ---------------------------------------------------- rotate (S4c)

    /**
     * The web's rotateFileKey on a phone: fresh content key, old
     * history dropped with the old key (history=drop), then every
     * outgoing envelope re-sealed to the new key so no grant goes
     * stale (resealOutgoing).
     */
    private fun rotateFile(row: Row) {
        val c = api ?: return
        val rk = rootKey ?: return
        if (busy) return
        if (row.encVersion <= 0 || row.isDir || row.encKey == null) {
            notice = getString(R.string.nothing_to_rotate_here)
            return
        }
        busy = true
        notice = null
        Thread {
            try {
                val parentKey = Chain.keyFor(c, rk, row.parentId)
                val oldKey = FxCore.unwrapChild(parentKey, row.id, row.encKey!!)
                val container = c.download(row.id)
                val plain = FxCore.decryptBytes(row.id, oldKey, container)
                val newKey = Chain.randomBytes(32)
                val rotated = FxCore.encryptBytes(row.id, newKey, plain)
                val wrapped = FxCore.wrapChild(parentKey, row.id, newKey)
                c.putContent(
                    row.id,
                    rotated,
                    java.util.Base64.getEncoder().encodeToString(wrapped),
                    dropHistory = true
                )
                // Reseal every outgoing envelope (5.5): the raw key is
                // the same value the grantee's envelope must now carry.
                val outgoing = c.outgoingShares(row.id)
                var resealed = 0
                val failed = ArrayList<String>()
                for (s in outgoing) {
                    val pub = try {
                        c.publicKeyOf(s.username)
                    } catch (e: Throwable) {
                        null
                    }
                    if (pub == null) {
                        failed.add(s.username)
                        continue
                    }
                    try {
                        val env = java.util.Base64.getEncoder().encodeToString(
                            FxCore.eciesSeal(
                                Chain.decodeB64(pub.public), newKey, row.id, s.username
                            )
                        )
                        c.putShareEnvelope(s.id, env)
                        resealed++
                    } catch (e: Throwable) {
                        failed.add(s.username)
                    }
                }
                val failedMsg = if (failed.isEmpty()) "" else " (${failed.joinToString()} failed)"
                runOnUiThread {
                    busy = false
                    loadTree() // refreshes the row's key record
                    notice = if (outgoing.isEmpty()) {
                        "Key rotated"
                    } else {
                        "Key rotated, resealed for $resealed$failedMsg"
                    }
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = getString(R.string.rotate_failed_1, e.message)
                }
            }
        }.start()
    }

    // ------------------------------------------------------------------- ui

    @Composable
    private fun AppUi() {
        // The header's shape follows the step (see the wiring above).
        LaunchedEffect(step) {
            // The user menu carries the way out (and help, and the
            // settings) wherever a session exists to act on - the
            // web's dropdown, in the header that has always rendered.
            findViewById<TextView>(R.id.headerUser).visibility =
                if (step == Step.LOGIN) View.GONE else View.VISIBLE
            findViewById<TextView>(R.id.headerUser).text =
                (if (myUsername.isEmpty()) "Account" else myUsername) + " \u25BE"
            // Trash is a destination of the file screens only.
            findViewById<ImageView>(R.id.headerTrash).visibility =
                if (step == Step.FILES) View.VISIBLE else View.GONE
            // A silent catch-up on arrival at the file screens: the
            // enabled rules run once per session open (folder sync).
            if (step == Step.FILES) scheduleCatchUp()
        }
        // The server's theme over the system default (the web's
        // theme section): "system" defers to the device.
        val dark = when (themeMode) {
            "dark" -> true
            "light" -> false
            else -> isSystemInDarkTheme()
        }
        MaterialTheme(
            // The feature graphic's field becomes the light theme's
            // canvas (device pass: "use this subtle light blue as the
            // background everywhere"); primary darkens to the shadow
            // blue so links and buttons stay readable on it. The dark
            // scheme stays untouched - the blue on dark would not.
            colorScheme = if (dark) darkColorScheme() else lightColorScheme().copy(
                background = Color(0xFFD5EEFB),
                primary = Color(0xFF00598F)
            )
        ) {
            // MaterialTheme only provides colors; Surface paints them.
            // Without this the screens are transparent and the dark XML
            // window shows through under light-mode text - unreadable.
            Surface(Modifier.fillMaxSize()) {
                val sharing = shareFor
                val shown = preview
                val o = office
                val vrow = versionsFor
                val erow = editorRow
                when {
                    trashOpen -> TrashUi()
                    helpOpen -> HelpUi()
                    settingsOpen -> SettingsUi()
                    sharing != null -> ShareUi(sharing)
                    o != null -> OfficeUi(o)
                    shown != null -> PreviewUi(shown)
                    // The editor took the preview's place; a version's
                    // preview (no Edit there) still sits above its list.
                    erow != null -> EditorUi(erow)
                    versionsOpen && vrow != null -> VersionsUi(vrow)
                    groupsOpen -> GroupsUi()
                    syncOpen -> SyncUi()
                    searchOpen -> SearchUi()
                    step == Step.LOGIN -> LoginUi()
                    step == Step.PASSPHRASE -> UnlockUi()
                    else -> FilesUi()
                }
                // Row-action dialogs: they float above whichever screen
                // is up (AlertDialogs live in their own window).
                if (aboutOpen) AboutDialog()
                if (feedbackOpen) FeedbackDialogUi()
                createDialog?.let { CreateUi(it) }
                rowMenu?.let { RowMenuUi(it) }
                deleteConfirm?.let { DeleteUi(it) }
                decryptConfirm?.let { DecryptConfirmUi(it) }
                purgeConfirm?.let { PurgeUi(it) }
                if (emptyConfirm) EmptyTrashUi()
                deleteVersionConfirm?.let { v ->
                    vrow?.let { r -> DeleteVersionUi(r, v) }
                }
                if (editorCloseConfirm) EditorCloseUi()
                deleteGroupConfirm?.let { DeleteGroupUi(it) }
            }
        }
    }

    @Composable
    private fun LoginUi() {
        val storedServer = prefs.getString("base", "") ?: ""
        var server by remember {
            mutableStateOf(if (storedServer.isEmpty()) DEFAULT_SERVER else storedServer)
        }
        var user by remember { mutableStateOf(prefs.getString("user", "") ?: "") }
        var password by remember { mutableStateOf("") }
        var displayName by remember { mutableStateOf("") }
        var registerMode by remember { mutableStateOf(false) }
        var serverBanner by remember { mutableStateOf("") }
        // The deployment's notice, re-read when the server field
        // settles: a banner belongs to the server it names.
        LaunchedEffect(server) {
            delay(600)
            val target = server
            Thread {
                val text = try {
                    ApiClient(target).loginBanner()
                } catch (e: Throwable) {
                    ""
                }
                runOnUiThread { if (server == target) serverBanner = text }
            }.start()
        }
        Column(
            // Scrollable: register mode plus a keyboard leaves no
            // screen that fits without it - everything must stay
            // reachable, especially the feedback line.
            Modifier.fillMaxSize()
                .padding(horizontal = 24.dp)
                .verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            if (serverBanner.isNotEmpty()) {
                val warn =
                    if (isSystemInDarkTheme()) Color(0xFFFFC164) else Color(0xFF7A4A00)
                Text(
                    serverBanner,
                    fontSize = 13.sp,
                    lineHeight = 18.sp,
                    color = warn,
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color(0x24F59E0B), RoundedCornerShape(8.dp))
                        .padding(horizontal = 12.dp, vertical = 10.dp)
                )
                Spacer(Modifier.height(12.dp))
            }
            // The feedback belongs where the eye is: above the form,
            // not below the fold - on small screens (or with the
            // keyboard up) a bottom notice never gets seen, which is
            // exactly how "the account was created, but nobody said
            // so" happens.
            notice?.let {
                Text(
                    it,
                    color = MaterialTheme.colorScheme.error,
                    fontSize = 14.sp,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(8.dp))
            }
            // The feature graphic's mark as the hero of the form: the
            // same cloud the store banner shows, on the light blue field.
            Image(
                painter = painterResource(R.drawable.ic_launcher_foreground),
                contentDescription = "fxcloud",
                modifier = Modifier.size(140.dp)
            )
            Spacer(Modifier.height(20.dp))
            OutlinedTextField(
                server, { server = it },
                label = { Text(getString(R.string.server_https)) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                user, { user = it },
                label = { Text(getString(R.string.username)) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                password, { password = it },
                label = {
                    Text(if (registerMode) "Password (min8 characters)" else "Password")
                },
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                modifier = Modifier.fillMaxWidth()
            )
            if (registerMode) {
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    displayName, { displayName = it },
                    label = { Text(getString(R.string.display_name_optional)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    getString(R.string.a_username_needs3_characters_a_password8),
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                )
            }
            Spacer(Modifier.height(16.dp))
            Button(
                {
                    if (registerMode) {
                        doRegister(server, user, password, displayName)
                    } else {
                        doLogin(server, user, password)
                    }
                },
                enabled = !busy && server.isNotBlank() && user.isNotBlank() &&
                    password.isNotBlank() &&
                    (!registerMode || (password.length >= 8 && user.length >= 3)),
                modifier = Modifier.fillMaxWidth()
            ) {
                if (busy) {
                    CircularProgressIndicator(Modifier.height(18.dp).width(18.dp), strokeWidth = 2.dp)
                } else {
                    Text(if (registerMode) "Create account" else "Sign in")
                }
            }
            TextButton({
                registerMode = !registerMode
                password = ""
                notice = null
            }) {
                Text(
                    if (registerMode) "Have an account? Sign in"
                    else "No account yet? Create one"
                )
            }
        }
    }

    @Composable
    private fun UnlockUi() {
        var secret by remember { mutableStateOf("") }
        var recovery by remember { mutableStateOf(false) }
        // The fingerprint gate asks on its own when the pane appears;
        // the button below repeats the question after a cancel.
        LaunchedEffect(Unit) {
            if (bioAvailable()) {
                askBiometric("Unlock fxcloud") { bioUnlockSession() }
            }
        }
        Column(
            Modifier.fillMaxSize().padding(horizontal = 24.dp),
            verticalArrangement = Arrangement.Center
        ) {
            Text(
                if (recovery) "Lost the passphrase?"
                else "This account is encrypted."
            )
            Spacer(Modifier.height(4.dp))
            Text(
                if (recovery) {
                    "Enter the32-byte recovery key as hex (grouping is ignored)."
                } else {
                    "Enter your storage passphrase to unlock it for this session."
                },
                fontSize = 14.sp,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
            )
            Spacer(Modifier.height(16.dp))
            OutlinedTextField(
                secret, { secret = it },
                label = {
                    Text(if (recovery) "Recovery key (hex)" else "Storage passphrase")
                },
                singleLine = true,
                visualTransformation = if (recovery) {
                    VisualTransformation.None
                } else {
                    PasswordVisualTransformation()
                },
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(16.dp))
            Button(
                {
                    if (recovery) doRecovery(secret) else doUnlock(secret)
                },
                enabled = !busy && secret.isNotBlank(),
                modifier = Modifier.fillMaxWidth()
            ) {
                if (busy) {
                    CircularProgressIndicator(Modifier.height(18.dp).width(18.dp), strokeWidth = 2.dp)
                } else {
                    Text(if (recovery) "Unlock with recovery key" else "Unlock")
                }
            }
            if (bioAvailable()) {
                TextButton(
                    { askBiometric("Unlock fxcloud") { bioUnlockSession() } },
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth()
                ) { Text(getString(R.string.unlock_with_fingerprint)) }
            }
            TextButton({
                recovery = !recovery
                secret = ""
                notice = null
            }) {
                Text(
                    if (recovery) "Use the passphrase instead"
                    else "Forgot the passphrase? Use the recovery key"
                )
            }
            notice?.let {
                Text(it, color = MaterialTheme.colorScheme.error)
            }
        }
    }

    /** One tile of the grid view: a cached thumbnail for plaintext
     *  images, an icon otherwise (the server is key-blind for
     *  encrypted rows - their tiles show a lock and still open on
     *  click through the lightbox's client-side decrypt), and the
     *  list's own click dispatch. */
    @Composable
    private fun GridTile(row: Row) {
        val isImage = !row.isDir && previewKind(row.name, row.mime) == Kind.IMAGE
        val isVideo = !row.isDir && previewKind(row.name, row.mime) == Kind.VIDEO
        val isEncrypted = row.encVersion > 0
        var bmp by remember(row.id, row.size) { mutableStateOf<Bitmap?>(null) }
        LaunchedEffect(row.id, row.size) {
            if ((isImage || isVideo) && bmp == null) {
                val key = "${row.id}:${row.size}"
                val hit = thumbCache.get(key)
                if (hit != null) {
                    bmp = hit
                } else {
                    val c = api
                    if (c != null) {
                        Thread {
                            // A folder's worth of parallel full-file
                            // decrypts starves the previews (field report:
                            // thumbnails trickling, an opened photo waiting
                            // behind the pile) - three slots keep the grid
                            // busy without the flood.
                            thumbSlots.acquire()
                            try {
                                // The server is key-blind: an encrypted row's
                                // thumbnail is downloaded, decrypted and sampled
                                // right here - the same bytes a review opens one
                                // by one, only lazy and cached. decodeImage also
                                // honours the camera's EXIF orientation.
                                val decoded = try {
                                    if (isVideo) {
                                        // A clip's tile is the frame that
                                        // says what it is - see videoFrame.
                                        videoFrame(c, row)
                                    } else if (isEncrypted) {
                                        val raw = c.download(row.id)
                                        val plain = decryptBody(c, row, raw)
                                        // What the decrypting side learns, it
                                        // teaches: the capture date exists only
                                        // in this plaintext - fill it onto the
                                        // row (once), so the timeline groups by
                                        // the day the photo was taken.
                                        val taken = captureDateOf(plain)
                                        if (taken != null && row.takenAt == null) {
                                            c.taken(row.id, taken)
                                            runOnUiThread {
                                                rows = rows.map {
                                                    if (it.id == row.id) it.copy(takenAt = taken)
                                                    else it
                                                }
                                            }
                                        }
                                        decodeImage(plain, 420)
                                    } else {
                                        c.thumb(row.id, 320, row.size)?.let {
                                            BitmapFactory.decodeByteArray(it, 0, it.size)
                                        }
                                    }
                                } catch (e: Throwable) {
                                    null
                                }
                                if (decoded != null) {
                                    thumbCache.put(key, decoded)
                                    runOnUiThread { bmp = decoded }
                                }
                            } finally {
                                thumbSlots.release()
                            }
                        }.start()
                    }
                }
            }
        }
        Column(
            Modifier
                .padding(4.dp)
                .clickable {
                    if (selection.isNotEmpty()) {
                        toggleSelect(row.id)
                    } else if (transfer != null) {
                        if (row.isDir) openFolder(row.id)
                    } else if (row.isDir) {
                        openFolder(row.id)
                    } else {
                        loadPreview(row)
                    }
                }
        ) {
            val b = bmp
            Box(Modifier.fillMaxWidth()) {
                if ((isImage || isVideo) && b != null) {
                    Image(
                        bitmap = b.asImageBitmap(),
                        contentDescription = row.name,
                        modifier = Modifier.fillMaxWidth().aspectRatio(1f),
                        contentScale = ContentScale.Crop
                    )
                } else {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .aspectRatio(1f)
                            .background(
                                MaterialTheme.colorScheme.surfaceVariant,
                                RoundedCornerShape(8.dp)
                            ),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            if (row.isDir) "📁"
                            else if (row.encVersion > 0) "🔒" else if (isVideo) "🎬" else "📄",
                            fontSize = 34.sp
                        )
                    }
                }
                // A folder tile wears the padlock when its key record
                // says ciphertext lives below (a file tile already
                // swaps its glyph for the lock) - the web's enc-mark,
                // on the corner so the folder stays a folder.
                if (row.isDir && row.encKey != null) {
                    Text(
                        "\uD83D\uDD12",
                        fontSize = 15.sp,
                        modifier = Modifier
                            .align(Alignment.TopStart)
                            .padding(4.dp)
                            .semantics {
                                contentDescription =
                                    getString(R.string.encrypted)
                            }
                    )
                }
                // migrations/025: a blob whose checksum failed wears a
                // warning - corruption is shown, not quietly served.
                if (row.hashBad != 0) {
                    Text(
                        "⚠",
                        fontSize = 15.sp,
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(4.dp)
                            .semantics {
                                contentDescription = getString(R.string.file_damaged)
                            }                    )
                }
            }
            Text(
                row.name,
                fontSize = 12.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
        }
    }

    /** The folder's README as a banner above the rows (Nextcloud
     *  style): the content is the banner - no repeated heading -
     *  clamped to six lines with the toggle underneath, rendered
     *  through the editor's markdown pane (TextView and Html).
     *  Links are shown but not followed: the tap belongs to
     *  expanding. Any casing of README.md counts (loadTree). */
    @Composable
    private fun ReadmeBanner(html: String) {
        var expanded by remember(html) { mutableStateOf(false) }
        // "Show more" only where there IS more (field report: save the
        // space) - the layout decides, not the button.
        var clamped by remember(html) { mutableStateOf(false) }
        val color = MaterialTheme.colorScheme.onBackground
        val link = MaterialTheme.colorScheme.primary
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 6.dp)
                .background(
                    MaterialTheme.colorScheme.surfaceVariant,
                    RoundedCornerShape(10.dp)
                )
                .then(
                    if (expanded) Modifier
                    else Modifier.clickable { expanded = true }
                )
        ) {
            AndroidView(
                factory = { ctx ->
                    val tv = TextView(ctx)
                    ScrollView(ctx).apply {
                        isFillViewport = false
                        addView(
                            tv,
                            ViewGroup.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                ViewGroup.LayoutParams.WRAP_CONTENT
                            )
                        )
                    }
                },
                update = { sv ->
                    val tv = sv.getChildAt(0) as TextView
                    // Set only when the source changed: re-setting the
                    // text would reset a scrolled banner to the top.
                    if (tv.tag != html) {
                        tv.tag = html
                        tv.textSize = 14f
                        tv.setTextColor(color.toArgb())
                        tv.setLinkTextColor(link.toArgb())
                        tv.text = Html.fromHtml(html, Html.FROM_HTML_MODE_COMPACT)
                    }
                    tv.maxLines = if (expanded) Int.MAX_VALUE else 6
                    tv.ellipsize = if (expanded) null else TextUtils.TruncateAt.END
                    // The last line knows whether it carries an ellipsis -
                    // that, not the button's existence, decides.
                    tv.doOnNextLayout { v ->
                        val l = (v as TextView).layout ?: return@doOnNextLayout
                        clamped = if (expanded) l.lineCount > 6
                        else l.lineCount >= 6 && l.getEllipsisCount(5) > 0
                    }
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .then(
                        if (expanded) Modifier.heightIn(max = 520.dp)
                        else Modifier.wrapContentHeight()
                    )
                    .padding(horizontal = 12.dp)
            )
            if (clamped) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clickable { expanded = !expanded }
                        .padding(horizontal = 12.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Spacer(Modifier.weight(1f))
                    Text(
                        if (expanded) getString(R.string.show_less)
                        else getString(R.string.show_more),
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            }
        }
    }

    /** Open the search screen (the toolbar's pictogram). */
    private fun openSearch() {
        searchOpen = true
        searchQuery = ""
        searchResults = null
        searchNote = ""
    }

    private fun closeSearch() {
        searchOpen = false
        searchQuery = ""
        searchResults = null
        searchNote = ""
    }

    /** Run one query (debounced by the field's own button; the server
     *  walks the tree under the caps - concepts/search.md). */
    private fun runSearch(q: String) {
        val c = api ?: return
        if (q.trim().length < 2) {
            searchResults = null
            searchNote = ""
            return
        }
        busy = true
        notice = null
        Thread {
            try {
                val res = c.search(q, searchRegex)
                val treeStamp = c.searchStamp()
                val arr = res.getJSONArray("entries")
                val walk = ArrayList<SearchHit>(arr.length())
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    walk.add(
                        SearchHit(
                            Row.from(o),
                            o.optString("match", "name"),
                            o.optString("snippet")
                        )
                    )
                }
                // The index half (section 12): what the walk cannot see
                // - encrypted content - answered locally from the
                // account's own ciphertext. Optional: any failure leaves
                // the walk's answer alone.
                var indexed = emptyList<SearchIndex.Hit>()
                val rk = rootKey
                if (rk != null) {
                    try {
                        SearchIndex.ensure(c, rk, treeStamp) { row, raw ->
                            decryptBody(c, row, raw)
                        }
                        indexed = SearchIndex.match(q, searchRegex)
                    } catch (e: Throwable) {
                        /* the walk already answered */
                    }
                }
                // Name matches first, then text matches - one order, two
                // sources, deduplicated by id (a plaintext row can match
                // in both).
                val seen = HashSet<Long>()
                val merged = ArrayList<SearchHit>()
                for (src in listOf(
                    walk.filter { it.match == "name" },
                    indexed.filter { it.match == "name" }
                        .map { SearchHit(Row.from(it.row), it.match, it.snippet) },
                    walk.filter { it.match == "text" },
                    indexed.filter { it.match == "text" }
                        .map { SearchHit(Row.from(it.row), it.match, it.snippet) }
                )) {
                    for (h in src) {
                        if (!seen.add(h.row.id)) continue
                        merged.add(h)
                    }
                }
                val partial = rk != null && SearchIndex.isPartial()
                runOnUiThread {
                    busy = false
                    searchResults = merged
                    searchNote = when {
                        res.optBoolean("truncated") -> getString(R.string.search_truncated)
                        partial -> getString(R.string.search_indexPartial)
                        else -> ""
                    }
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    searchResults = emptyList()
                    searchNote = getString(R.string.search_failed, e.message)
                }
            }
        }.start()
    }

    /** A hit behaves like the file in its folder: folders open, files
     *  preview (the search screen stays underneath). */
    private fun onSearchHit(row: Row) {
        if (row.isDir) {
            closeSearch()
            openFolder(row.id)
        } else {
            loadPreview(row)
        }
    }

    /** The search screen: the field on top, the hits as the listing's
     *  rows - name, meta, the context line, and which side matched. */
    @Composable
    private fun SearchUi() {
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                TextButton({ closeSearch() }) { Text(getString(R.string.u2190_back_5)) }
                OutlinedTextField(
                    searchQuery,
                    { searchQuery = it },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                    placeholder = { Text(getString(R.string.search_placeholder)) }
                )
                // The regex mode pill (concepts/search.md section 7).
                TextButton({ searchRegex = !searchRegex }) {
                    Text(
                        ".*",
                        fontWeight = if (searchRegex) FontWeight.Bold else FontWeight.Normal,
                        color = if (searchRegex) MaterialTheme.colorScheme.primary
                        else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.55f)
                    )
                }
                IconButton({ runSearch(searchQuery) }, enabled = !busy) {
                    Icon(
                        Icons.Default.Search,
                        contentDescription = getString(R.string.search_placeholder),
                        modifier = Modifier.size(22.dp)
                    )
                }
            }
            searchNote.takeIf { it.isNotBlank() }?.let {
                Text(
                    it,
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
                )
            }
            val hits = searchResults
            if (hits != null && hits.isEmpty() && searchNote.isBlank()) {
                Text(
                    getString(R.string.search_empty),
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 24.dp)
                )
            }
            if (hits != null && hits.isNotEmpty()) {
                LazyColumn(Modifier.weight(1f)) {
                    items(hits, key = { it.row.id }) { hit -> SearchRow(hit) }
                }
            }
        }
    }

    @Composable
    private fun SearchRow(hit: SearchHit) {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable { onSearchHit(hit.row) }
                .padding(horizontal = 16.dp, vertical = 8.dp)
        ) {
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        hit.row.name,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false)
                    )
                    if (hit.row.encVersion > 0 || hit.row.encKey != null) {
                        // Same mark as the file list (web's .enc-mark).
                        Text(
                            "\uD83D\uDD12",
                            fontSize = 12.sp,
                            modifier = Modifier
                                .padding(start = 4.dp)
                                .semantics {
                                    contentDescription =
                                        getString(R.string.encrypted)
                                }
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    Text(
                        if (hit.match == "name") getString(R.string.search_in_name)
                        else getString(R.string.search_in_text),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier
                            .background(
                                MaterialTheme.colorScheme.primary.copy(alpha = 0.12f),
                                RoundedCornerShape(999.dp)
                            )
                            .padding(horizontal = 6.dp, vertical = 1.dp)
                    )
                }
                val meta = listOf(
                    formatSize(hit.row.size),
                    hit.row.modifiedAt?.takeIf { it.isNotBlank() }?.let { formatDate(it) }
                ).filter { !it.isNullOrBlank() }.joinToString(" · ")
                Text(
                    meta,
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                )
                hit.snippet?.takeIf { it.isNotBlank() }?.let {
                    Text(
                        it,
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f),
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }
    }

    @OptIn(ExperimentalFoundationApi::class)
    @Composable
    private fun FilesUi() {
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth()
                    .heightIn(min = 44.dp)
                    .background(MaterialTheme.colorScheme.onSurface.copy(alpha = 0.06f))
                    .padding(horizontal = 12.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (selection.isNotEmpty()) {
                    TextButton({ selection = emptySet() }) { Text(getString(R.string.u2715)) }
                }
                // The path bar, the web's renderBreadcrumb in kind: earlier
                // segments are links (underlined, accent-colored like the
                // web's), the current folder semibold, "›" between - and
                // never an empty strip: without crumbs the bar still says
                // "Home", exactly like the web's root view. Every color is
                // explicit here so no inherited value can make it vanish.
                Row(
                    Modifier.weight(1f)
                        .horizontalScroll(rememberScrollState()),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    val path = crumbs.ifEmpty { listOf(Crumb(null, "Home", 0, 0)) }
                    path.forEachIndexed { i, crumb ->
                        if (i > 0) {
                            Text(
                                "›",
                                fontSize = 14.sp,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.5f),
                                modifier = Modifier.padding(horizontal = 4.dp)
                            )
                        }
                        if (i == path.lastIndex) {
                            Text(
                                crumb.name,
                                maxLines = 1,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                        } else {
                            TextButton({
                                if (crumb.id != parent) openFolder(crumb.id)
                            }) {
                                Text(
                                    crumb.name,
                                    maxLines = 1,
                                    fontSize = 14.sp,
                                    color = MaterialTheme.colorScheme.primary,
                                    textDecoration = TextDecoration.Underline
                                )
                            }
                        }
                    }
                }
                // The web's hidden-toggle in the toolbar: dot-entries
                // are off by default, this flips them for the listing
                // (and the gallery swipe) without a refetch.
                // The search (concepts/search.md): a picture, like the
                // rest of the toolbar - the field lives on its own
                // screen so the list keeps its width.
                IconButton({ openSearch() }, enabled = !busy) {
                    Icon(
                        Icons.Default.Search,
                        contentDescription = getString(R.string.search_placeholder),
                        modifier = Modifier.size(20.dp)
                    )
                }
                // The toolbar carries pictograms now (field report: the
                // words "hide, sort, view" together do not fit a phone
                // width) - the eye says hidden-files just as well.
                IconButton({ saveShowHidden(!showHidden) }, enabled = !busy) {
                    Icon(
                        Icons.Default.VisibilityOff,
                        contentDescription = getString(R.string.hidden),
                        tint = if (showHidden) MaterialTheme.colorScheme.primary
                        else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.55f)
                    )
                }
                var sortOpen by remember { mutableStateOf(false) }
                Box {
                    IconButton({ sortOpen = true }, enabled = !busy) {
                        Icon(
                            Icons.AutoMirrored.Filled.Sort,
                            contentDescription = getString(R.string.sort)
                        )
                    }
                    DropdownMenu(sortOpen, { sortOpen = false }) {
                        fun pick(k: SortKey, asc: Boolean) {
                            sortKey = k
                            sortAsc = asc
                            sortOpen = false
                            resort()
                        }
                        DropdownMenuItem(
                            { Text(getString(R.string.name_a_to_z)) },
                            onClick = { pick(SortKey.NAME, true) }
                        )
                        DropdownMenuItem(
                            { Text(getString(R.string.name_z_to_a)) },
                            onClick = { pick(SortKey.NAME, false) }
                        )
                        DropdownMenuItem(
                            { Text(getString(R.string.size_largest_first)) },
                            onClick = { pick(SortKey.SIZE, false) }
                        )
                        DropdownMenuItem(
                            { Text(getString(R.string.size_smallest_first)) },
                            onClick = { pick(SortKey.SIZE, true) }
                        )
                        DropdownMenuItem(
                            { Text(getString(R.string.date_newest_first)) },
                            onClick = { pick(SortKey.MODIFIED, false) }
                        )
                        DropdownMenuItem(
                            { Text(getString(R.string.date_oldest_first)) },
                            onClick = { pick(SortKey.MODIFIED, true) }
                        )
                    }
                }
                // The view is a dropdown (the testers' wish, web parity):
                // every view at once instead of clicking through.
                var viewOpen by remember { mutableStateOf(false) }
                Box {
                    IconButton({ viewOpen = true }, enabled = !busy) {
                        Icon(
                            when (viewMode) {
                                "grid" -> Icons.Default.GridView
                                "timeline" -> Icons.Default.DateRange
                                else -> Icons.AutoMirrored.Filled.ViewList
                            },
                            contentDescription = getString(R.string.view)
                        )
                    }
                    DropdownMenu(viewOpen, { viewOpen = false }) {
                        DropdownMenuItem(
                            { Text(getString(R.string.view_list)) },
                            leadingIcon = {
                                Icon(Icons.AutoMirrored.Filled.ViewList, null)
                            },
                            onClick = {
                                viewMode = "list"
                                prefs.edit().putString("viewmode_str", viewMode).apply()
                                viewOpen = false
                            }
                        )
                        DropdownMenuItem(
                            { Text(getString(R.string.view_grid)) },
                            leadingIcon = { Icon(Icons.Default.GridView, null) },
                            onClick = {
                                viewMode = "grid"
                                prefs.edit().putString("viewmode_str", viewMode).apply()
                                viewOpen = false
                            }
                        )
                        DropdownMenuItem(
                            { Text(getString(R.string.view_timeline)) },
                            leadingIcon = { Icon(Icons.Default.DateRange, null) },
                            onClick = {
                                viewMode = "timeline"
                                prefs.edit().putString("viewmode_str", viewMode).apply()
                                viewOpen = false
                            }
                        )
                    }
                }
                // The + at the far right of the home row (field report:
                // it sat alone in a row of its own).
                CreateMenu()
                // The way out sits in the XML header's user menu - the
                // one element this device has always rendered.
            }
            // The action row: its own line with the full width. Packed
            // into the toolbar row above, the buttons fell past the edge
            // in portrait - the field report was "use this folder" only
            // appearing after rotating the phone.
            Row(verticalAlignment = Alignment.CenterVertically) {
                when {
                    pendingShare.isNotEmpty() -> {
                        Text(
                            getString(R.string.share_incoming, pendingShare.size),
                            fontSize = 13.sp
                        )
                        TextButton({ pendingShare = emptyList() }) {
                            Text(getString(R.string.share_discard))
                        }
                        TextButton({
                            val queued = pendingShare
                            pendingShare = emptyList()
                            doUpload(queued)
                        }, enabled = !busy) {
                            // The state at the moment of sending.
                            if (encryptUploads) {
                                Icon(
                                    Icons.Default.Lock,
                                    null,
                                    Modifier.size(14.dp)
                                )
                                Spacer(Modifier.width(4.dp))
                            }
                            Text(getString(R.string.share_upload_here))
                        }
                    }
                    syncPickingTarget -> {
                        IconButton({ cancelSyncTargetPick() }) {
                            Icon(
                                Icons.Default.Close,
                                contentDescription = getString(R.string.cancel_6),
                                modifier = Modifier.size(20.dp)
                            )
                        }
                        TextButton({ confirmSyncTargetPick() }, enabled = !busy) {
                            Text(getString(R.string.use_this_folder))
                        }
                    }
                    transfer != null -> {
                        IconButton({ cancelTransfer() }) {
                            Icon(
                                Icons.Default.Close,
                                contentDescription = getString(R.string.cancel_5),
                                modifier = Modifier.size(20.dp)
                            )
                        }
                        TextButton({ executeTransfer() }, enabled = !busy) {
                            Text(if (transfer!!.copy) "Copy here" else "Move here")
                        }
                    }
                    selection.isNotEmpty() -> SelectionActions()
                    else -> {}
                }
                if (busy) {
                    CircularProgressIndicator(Modifier.width(16.dp).height(16.dp), strokeWidth = 2.dp)
                }
            }
            notice?.let {
                Text(
                    it,
                    color = MaterialTheme.colorScheme.error,
                    fontSize = 13.sp,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
                )
            }
            readmeBanner?.let { html ->
                ReadmeBanner(html)
            }
            // The tile views: the grid (thumbnails from
            // /api/files/thumb) and the timeline (the same tiles under
            // the day's heading, newest first by default) - same order
            // rules and the same click dispatch as the list. With
            // nothing to show the table keeps its empty-state message
            // (the web's trick).
            val visible =
                if (showHidden) rows
                else rows.filter { !it.name.startsWith(".") }
            if (viewMode != "list" && visible.isNotEmpty()) {
                if (viewMode == "timeline") {
                    // Day first, timestamp second: capture dates and
                    // server stamps meet here, and only the day key
                    // keeps one day's tiles under one heading.
                    val ordered = visible.sortedWith(
                        compareBy({ timelineDayOf(it) }, { it.takenAt ?: it.modifiedAt ?: "" })
                    )
                    val byDate = if (timelineDesc) ordered.reversed() else ordered
                    LazyVerticalGrid(
                        columns = GridCells.Adaptive(minSize = 104.dp),
                        modifier = Modifier.weight(1f),
                        contentPadding = PaddingValues(4.dp)
                    ) {
                        item(span = { GridItemSpan(maxLineSpan) }, key = "order") {
                            TextButton({
                                timelineDesc = !timelineDesc
                                prefs.edit().putBoolean("timedir", timelineDesc).apply()
                            }, enabled = !busy) {
                                Text(
                                    if (timelineDesc) getString(R.string.timeline_newest)
                                    else getString(R.string.timeline_oldest)
                                )
                            }
                        }
                        var lastDay: String? = null
                        byDate.forEach { row ->
                            val day = timelineDayOf(row)
                            if (day != lastDay) {
                                lastDay = day
                                item(span = { GridItemSpan(maxLineSpan) }, key = "h$day") {
                                    Text(
                                        day.ifEmpty { "-" },
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = MaterialTheme.colorScheme.onSurface
                                            .copy(alpha = 0.6f),
                                        modifier = Modifier.padding(top = 8.dp, bottom = 2.dp)
                                    )
                                }
                            }
                            item(key = "t${row.id}") { GridTile(row) }
                        }
                    }
                } else {
                    LazyVerticalGrid(
                        columns = GridCells.Adaptive(minSize = 104.dp),
                        modifier = Modifier.weight(1f),
                        contentPadding = PaddingValues(4.dp)
                    ) {
                        items(visible, key = { it.id }) { row -> GridTile(row) }
                    }
                }
            } else LazyColumn(Modifier.weight(1f)) {
                // The web's renderRows rule: dot-entries only with the
                // toggle on - and a folder whose entries are all hidden
                // says so instead of claiming it is empty.
                if (visible.isEmpty() && !busy) {
                    item {
                        Text(
                            if (rows.isNotEmpty()) {
                                "Everything here is hidden - tap Hidden in the path bar"
                            } else {
                                "This folder is empty"
                            },
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 24.dp)
                        )
                    }
                }
                items(visible, key = { it.id }) { row ->
                    val selected = row.id in selection
                    val tint =
                        if (selected) {
                            Modifier.background(
                                MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)
                            )
                        } else {
                            Modifier
                        }
                    Row(
                        Modifier.fillMaxWidth()
                            .then(tint)
                            .combinedClickable(
                                onClick = {
                                    if (selection.isNotEmpty()) toggleSelect(row.id)
                                    else onRow(row)
                                },
                                onLongClick = {
                                    // Long press selects: the first press
                                    // starts the selection with this row,
                                    // another one adds or drops it. While
                                    // picking a destination: nothing.
                                    if (transfer == null) toggleSelect(row.id)
                                }
                            )
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (selection.isNotEmpty()) {
                            Checkbox(
                                checked = selected,
                                onCheckedChange = { toggleSelect(row.id) }
                            )
                        }
                        Text(if (row.isDir) "\uD83D\uDCC1" else "\uD83D\uDCC4")
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    row.name,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f)
                                )
                                if (row.encVersion > 0 || row.encKey != null) {
                                    // The web's .enc-mark: ciphertext in
                                    // this row - a file by enc_version, a
                                    // folder by its key record (folders
                                    // never carry enc_version themselves,
                                    // ENCRYPTION.md 5.4).
                                    Text(
                                        "\uD83D\uDD12",
                                        fontSize = 13.sp,
                                        modifier = Modifier
                                            .padding(start = 6.dp)
                                            .semantics {
                                                contentDescription =
                                                    getString(R.string.encrypted)
                                            }
                                    )
                                }
                                if (row.hashBad != 0) {
                                    // migrations/025: damaged content is
                                    // badged where it is listed.
                                    Text(
                                        "⚠",
                                        fontSize = 13.sp,
                                        color = Color(0xFFC62828),
                                        modifier = Modifier
                                            .padding(start = 6.dp)
                                            .semantics {
                                                contentDescription =
                                                    getString(R.string.file_damaged)
                                            }
                                    )
                                }
                                row.groupName?.let { g ->
                                    // The web's .group-badge: the group's
                                    // name in a pill - a personal and a
                                    // group root of the same name tell
                                    // themselves apart (groups.md). It
                                    // may not eat the file name: one
                                    // line, a third of the row at most.
                                    Text(
                                        g,
                                        fontSize = 11.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Color(0xFF6B3FB5),
                                        modifier = Modifier
                                            .padding(start = 6.dp)
                                            .widthIn(max = 110.dp)
                                            .background(
                                                Color(0xFFF1ECFB),
                                                RoundedCornerShape(8.dp)
                                            )
                                            .padding(horizontal = 6.dp, vertical = 1.dp)
                                    )
                                }
                            }
                            if (!row.isDir) {
                                Text(
                                    formatSize(row.size),
                                    fontSize = 12.sp,
                                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                                )
                            }
                        }
                        if (selection.isEmpty() && transfer == null) {
                            TextButton({ rowMenu = row }) { Text(getString(R.string.u22ee), fontSize = 18.sp) }
                        }
                    }
                }
            }
        }
    }

    /** One row's public links onto the screen; a failed read keeps
     *  the section empty rather than breaking the share flow. */
    private fun loadPublicLinks(fileId: Long) {
        val c = api ?: return
        Thread {
            val list = try { c.linksFor(fileId) } catch (e: Throwable) { null }
            if (list != null) runOnUiThread { publicLinks = list }
        }.start()
    }

    /** Mint: the preset carries the mask, the expiry the mode and
     *  days - the server validates both, so a tampered value is a
     * 400, never a wider link. The URL is shown once, right here. */
    private fun mintPublicLink(row: Row) {
        val c = api ?: return
        if (busy) return
        val expiry = publicExpiry
        val mode: String
        val days: Long?
        if (expiry == "never") {
            mode = "never"
            days = null
        } else {
            val parts = expiry.split(":")
            mode = parts[0]
            days = parts[1].toLongOrNull() ?: 30L
        }
        val perms = publicPreset
        val label = publicLabel.ifBlank { null }
        val password = publicPassword.ifBlank { null }
        busy = true
        notice = null
        Thread {
            try {
                val url = c.linkCreate(row.id, perms, mode, days, label, password)
                runOnUiThread {
                    busy = false
                    publicUrl = url
                    publicLabel = ""
                    // The clear text lived only in this field.
                    publicPassword = ""
                    loadPublicLinks(row.id)
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = e.message ?: "Create link failed"
                }
            }
        }.start()
    }

    /** Revoke, then the list reloads - the web's rhythm. */
    private fun revokePublic(fileId: Long, id: Long) {
        val c = api ?: return
        if (busy) return
        busy = true
        Thread {
            try {
                c.linkRevoke(id)
                val links = c.linksFor(fileId)
                runOnUiThread {
                    publicLinks = links
                    busy = false
                    notice = getString(R.string.link_revoked)
                }
            } catch (e: Throwable) {
                runOnUiThread {
                    busy = false
                    notice = e.message ?: "Revoke failed"
                }
            }
        }.start()
    }

    private fun presetLabel(mask: Long) = when (mask) {
        4L -> "Add - upload only"
        15L -> "Full - upload, download and delete"
        else -> "Read - view and download"
    }

    private fun expiryLabel(mode: String) = when (mode) {
        "rolling:90" -> "90 days after last use"
        "fixed:30" -> "30 days after creation"
        "fixed:90" -> "90 days after creation"
        "never" -> "Never"
        else -> "30 days after last use"
    }

    /** One line to the clipboard with the toast the web's copy has. */
    private fun copyText(context: Context, text: String) {
        val clip =
            context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clip.setPrimaryClip(ClipData.newPlainText("fxcloud", text))
        Toast.makeText(context, "Copied", Toast.LENGTH_SHORT).show()
    }

    /** The folder-sync screen: the rules with their verdicts, the add
     *  flow's two picks, the live line while a run is on. No cancel
     *  and no notification - the spec's boundaries: this screen is
     *  the status truth. */
    @Composable
    private fun SyncUi() {
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                TextButton({ closeSync() }) { Text(getString(R.string.back)) }
                Text(
                    getString(R.string.folder_sync),
                    modifier = Modifier.weight(1f),
                    fontWeight = FontWeight.Medium
                )
                if (syncRunningId != null) {
                    CircularProgressIndicator(
                        Modifier.width(16.dp).height(16.dp), strokeWidth = 2.dp
                    )
                }
            }
            Column(
                Modifier.weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp)
            ) {
                Text(
                    getString(R.string.new_and_changed_files_in_a_phone_folder_upload_to_a_server_f),
                    fontSize = 13.sp,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f)
                )
                Spacer(Modifier.height(12.dp))
                if (syncRules.isEmpty() && syncRunningId == null) {
                    Text(
                        getString(R.string.no_rules_yet_add_a_folder_pair),
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                    )
                    Spacer(Modifier.height(8.dp))
                }
                syncRules.forEach { rule ->
                    val running = syncRunningId == rule.id
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .padding(bottom = 10.dp)
                            .background(
                                MaterialTheme.colorScheme.surfaceVariant,
                                RoundedCornerShape(10.dp)
                            )
                            .padding(12.dp)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(rule.sourceLabel, fontWeight = FontWeight.SemiBold)
                                Text(
                                    getString(R.string.s_1, rule.targetLabel),
                                    fontSize = 13.sp,
                                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f)
                                )
                            }
                            Switch(
                                checked = rule.enabled,
                                enabled = syncRunningId == null,
                                onCheckedChange = { on ->
                                    // A fresh list with a copied rule: the
                                    // state's structural equality swallows an
                                    // in-place mutation plus an equal reload
                                    // (same values both sides), which left the
                                    // switch visually stale until re-entry.
                                    syncRules = syncRules.map { o ->
                                        if (o.id == rule.id) o.copy(enabled = on)
                                        else o
                                    }
                                    SyncStore.save(filesDir, syncRules)
                                }
                            )
                        }
                        // The watermark's way out: without it every rule
                        // baselines a folder's whole past (the spec's
                        // quiet first run), which is wrong for a camera
                        // roll - there the old files are the point.
                        Row(
                            Modifier.fillMaxWidth().padding(top = 6.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                getString(R.string.upload_existing_files),
                                fontSize = 13.sp,
                                modifier = Modifier.weight(1f),
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.75f)
                            )
                            Switch(
                                checked = rule.includeExisting,
                                enabled = syncRunningId == null,
                                onCheckedChange = { on ->
                                    // Same rule as the switch above: a copied
                                    // rule in a fresh list, then persist that
                                    // list - no equal-reload to be swallowed.
                                    syncRules = syncRules.map { o ->
                                        if (o.id == rule.id) {
                                            o.copy(includeExisting = on)
                                        } else o
                                    }
                                    SyncStore.save(filesDir, syncRules)
                                }
                            )
                        }
                        if (running) {
                            Text(
                                "Syncing " + (syncLine ?: "…"),
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }
                        rule.lastRunAt?.let { at ->
                            Text(
                                getString(R.string.last_run_1, formatMillis(at)),
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.55f)
                            )
                        }
                        rule.lastResult?.let { r ->
                            Text(
                                r,
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
                            )
                        }
                        rule.lastError?.let { err ->
                            Text(
                                err,
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.error
                            )
                        }
                        // The field report: three wordy buttons overflow
                        // the card - the pictures the toolbar learned.
                        // The words stay as content descriptions.
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(
                                { runSyncRules(listOf(rule)) },
                                enabled = !running && syncRunningId == null
                            ) {
                                Icon(
                                    Icons.Default.PlayArrow,
                                    contentDescription = getString(R.string.sync_now),
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                            if (rule.lastDetails != null) {
                                IconButton(
                                    { syncDetails = rule.lastDetails },
                                    enabled = syncRunningId == null
                                ) {
                                    Icon(
                                        Icons.Default.Info,
                                        contentDescription = getString(R.string.details),
                                        modifier = Modifier.size(20.dp)
                                    )
                                }
                            }
                            Spacer(Modifier.weight(1f))
                            IconButton(
                                {
                                    val kept = SyncStore.load(filesDir)
                                        .filterNot { it.id == rule.id }
                                    SyncStore.save(filesDir, kept)
                                    SyncStore.dropManifest(filesDir, rule.id)
                                    syncRules = kept
                                },
                                enabled = syncRunningId == null
                            ) {
                                Icon(
                                    Icons.Default.Delete,
                                    contentDescription = getString(R.string.remove),
                                    tint = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        }
                    }
                }
                Button(
                    { pickSyncSource.launch(null) },
                    modifier = Modifier.fillMaxWidth()
                ) { Text(getString(R.string.add_folder_pair)) }
                Spacer(Modifier.height(8.dp))
                Text(
                    getString(R.string.runs_when_the_app_opens_and_every_15_minutes_in_the_backgrou),
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.55f)
                )
            }
            // The last run's failed files with their reasons: the
            // "why did nothing happen" answer, on demand.
            syncDetails?.let { d ->
                AlertDialog(
                    onDismissRequest = { syncDetails = null },
                    title = { Text(getString(R.string.last_run_details)) },
                    text = {
                        Text(
                            d,
                            fontSize = 13.sp,
                            fontFamily = FontFamily.Monospace,
                            modifier = Modifier.verticalScroll(rememberScrollState())
                        )
                    },
                    confirmButton = {
                        TextButton({ syncDetails = null }) { Text(getString(R.string.close_2)) }
                    }
                )
            }
        }
    }

    /** The About block: tagline, the app's build version from
     *  PackageManager, the server's from /api/version, the author -
     *  GitHub in the browser, the guide in the app's own help. */
    @Composable
    private fun AboutDialog() {
        val ctx = LocalContext.current
        AlertDialog(
            onDismissRequest = { aboutOpen = false },
            title = { Text(getString(R.string.about_fxcloud)) },
            text = {
                Column {
                    Text(getString(R.string.a_personal_cloud_in_one_binary), fontSize = 14.sp)
                    Spacer(Modifier.height(12.dp))
                    val appVer = remember {
                        try {
                            ctx.packageManager
                                .getPackageInfo(ctx.packageName, 0).versionName ?: "?"
                        } catch (e: Throwable) {
                            "?"
                        }
                    }
                    Text(
                        getString(R.string.app_1, appVer),
                        fontSize = 13.sp,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.75f)
                    )
                    Text(
                        if (aboutServer != null) "Server $aboutServer" else "Server …",
                        fontSize = 13.sp,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.75f)
                    )
                    Spacer(Modifier.height(12.dp))
                    Text(
                        getString(R.string.s_2026_patrick_frisch),
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.55f)
                    )
                    // The field report: three buttons in the dialog's
                    // button row overflow it - the links belong to the
                    // content, one per full-width line, and only Close
                    // stays below.
                    TextButton(
                        {
                            try {
                                ctx.startActivity(
                                    Intent(
                                        Intent.ACTION_VIEW,
                                        Uri.parse("https://github.com/floyd54/fxcloud")
                                    )
                                )
                            } catch (e: Throwable) {
                                // no browser to hand it to
                            }
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text(getString(R.string.github)) }
                    TextButton(
                        {
                            aboutOpen = false
                            openHelp()
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text(getString(R.string.user_guide)) }
                }
            },
            confirmButton = {
                TextButton({ aboutOpen = false }) { Text(getString(R.string.close)) }
            }
        )
    }

    /** S4a: share one row or a selection - grantee picker, fingerprint
     *  with TOFU, permissions, the existing shares (one row only), and
     *  the confirm dialogs before anything is sealed. */
    @Composable
    private fun ShareUi(rows: List<Row>) {
        var menuOpen by remember { mutableStateOf(false) }
        val single = rows.singleOrNull()
        val ctx = LocalContext.current
        // Fresh section per row: the URL of a link minted for another
        // row never shows here, and the form starts at the web's
        // defaults (Read,30 days after last use).
        LaunchedEffect(single?.id) {
            publicUrl = null
            publicLinks = emptyList()
            publicLabel = ""
            publicPreset = 1L
            publicExpiry = "rolling:30"
            if (single != null && single.encVersion == 0) loadPublicLinks(single.id)
        }
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                TextButton({
                    shareFor = null
                    shareDialog = null
                    notice = null
                }) { Text(getString(R.string.u2190_back_2)) }
                Text(
                    if (single != null) "Share: ${single.name}"
                    else "Share ${rows.size} items",
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    fontWeight = FontWeight.Medium
                )
                if (busy) {
                    CircularProgressIndicator(
                        Modifier.width(16.dp).height(16.dp), strokeWidth = 2.dp
                    )
                }
            }
            Column(
                Modifier.weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp)
            ) {
                Text(getString(R.string.grantee), fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(4.dp))
                Box {
                    TextButton({ menuOpen = true }, modifier = Modifier.fillMaxWidth()) {
                        Text(shareTarget ?: "Pick an account")
                    }
                    DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                        if (shareTargets.isEmpty()) {
                            DropdownMenuItem(
                                text = { Text(getString(R.string.no_accounts_yet)) },
                                onClick = { menuOpen = false }
                            )
                        }
                        shareTargets.forEach { t ->
                            val label = buildString {
                                append(t.username)
                                if (t.displayName.isNotEmpty() && t.displayName != t.username) {
                                    append(" (${t.displayName})")
                                }
                                if (!t.active) append(" (inactive)")
                            }
                            DropdownMenuItem(
                                text = { Text(label) },
                                onClick = {
                                    menuOpen = false
                                    selectShareTarget(t.username)
                                }
                            )
                        }
                    }
                }
                Spacer(Modifier.height(8.dp))
                val target = shareTarget
                val key = shareKey
                when {
                    target == null -> {}
                    busy && key == null -> Text(
                        getString(R.string.looking_up_keys),
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                    )
                    key == null -> Text(
                        // No key row (404): plaintext shares only - the
                        // web says this out loud instead of silence.
                        "No encryption keys for $target - plaintext shares only",
                        color = MaterialTheme.colorScheme.error
                    )
                    else -> Text(
                        getString(R.string.fingerprint_for_1_n_2, target, formatFingerprint(key.fingerprint)),
                        fontSize = 14.sp,
                        fontFamily = FontFamily.Monospace
                    )
                }
                Spacer(Modifier.height(12.dp))
                Text(getString(R.string.permissions), fontWeight = FontWeight.SemiBold)
                permOptions.forEach { (bit, label) ->
                    Row(
                        Modifier.fillMaxWidth().clickable { togglePerm(bit) },
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Checkbox(
                            checked = bit in sharePerms,
                            onCheckedChange = { togglePerm(bit) }
                        )
                        Text(label)
                    }
                }
                Spacer(Modifier.height(8.dp))
                Button(
                    { confirmShare() },
                    enabled = !busy && target != null,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(getString(R.string.share))
                }
                Spacer(Modifier.height(16.dp))
                if (single != null) {
                    Text(getString(R.string.existing_shares), fontWeight = FontWeight.SemiBold)
                    if (shareOutgoing.isEmpty()) {
                        Text(
                            getString(R.string.none_yet),
                            fontSize = 13.sp,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                        )
                    }
                    shareOutgoing.forEach { s ->
                        // The field report: the wordy revoke squeezed
                        // username and permissions - a picture, and the
                        // texts may shrink with an ellipsis.
                        Row(
                            Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(
                                    s.username,
                                    fontSize = 15.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    s.permissionNames.joinToString(", "),
                                    fontSize = 12.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
                                )
                            }
                            IconButton({ revokeShare(s.id) }, enabled = !busy) {
                                Icon(
                                    Icons.Default.Delete,
                                    contentDescription = getString(R.string.revoke_2),
                                    tint = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        }
                    }
                }
                if (single != null) {
                    Spacer(Modifier.height(16.dp))
                    Text(getString(R.string.public_link), fontWeight = FontWeight.SemiBold)
                    Text(
                        getString(R.string.anyone_with_the_link_can_open_it_no_account_needed),
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                    )
                    Spacer(Modifier.height(6.dp))
                    if (single.encVersion > 0) {
                        // The web hides its form the same way; the server
                        // refuses name-encrypted rows with its own reason.
                        Text(
                            getString(R.string.encrypted_entries_cannot_back_a_public_link_yet),
                            fontSize = 13.sp,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                        )
                    } else {
                        var presetOpen by remember { mutableStateOf(false) }
                        Box {
                            TextButton(
                                { presetOpen = true },
                                modifier = Modifier.fillMaxWidth()
                            ) { Text(presetLabel(publicPreset)) }
                            DropdownMenu(presetOpen, { presetOpen = false }) {
                                listOf(
                                    1L to "Read - view and download",
                                    4L to "Add - upload only",
                                    15L to "Full - upload, download and delete"
                                ).forEach { (mask, name) ->
                                    DropdownMenuItem({ Text(name) }, onClick = {
                                        publicPreset = mask
                                        presetOpen = false
                                    })
                                }
                            }
                        }
                        var expiryOpen by remember { mutableStateOf(false) }
                        Box {
                            TextButton(
                                { expiryOpen = true },
                                modifier = Modifier.fillMaxWidth()
                            ) { Text(expiryLabel(publicExpiry)) }
                            DropdownMenu(expiryOpen, { expiryOpen = false }) {
                                listOf(
                                    "rolling:30" to "30 days after last use",
                                    "rolling:90" to "90 days after last use",
                                    "fixed:30" to "30 days after creation",
                                    "fixed:90" to "90 days after creation",
                                    "never" to "Never"
                                ).forEach { (mode, name) ->
                                    DropdownMenuItem({ Text(name) }, onClick = {
                                        publicExpiry = mode
                                        expiryOpen = false
                                    })
                                }
                            }
                        }
                        OutlinedTextField(
                            publicLabel, { publicLabel = it },
                            label = { Text(getString(R.string.label_optional)) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        // Optional password (public_links.md section 14):
                        // the server hashes it; empty means an open link.
                        Spacer(Modifier.height(6.dp))
                        OutlinedTextField(
                            publicPassword, { publicPassword = it },
                            label = { Text(getString(R.string.public_password)) },
                            singleLine = true,
                            visualTransformation = PasswordVisualTransformation(),
                            modifier = Modifier.fillMaxWidth()
                        )
                        Spacer(Modifier.height(6.dp))
                        Button(
                            { mintPublicLink(single) },
                            enabled = !busy,
                            modifier = Modifier.fillMaxWidth()
                        ) { Text(getString(R.string.create_link)) }
                        publicUrl?.let { url ->
                            Spacer(Modifier.height(8.dp))
                            Text(
                                getString(R.string.copy_it_now_this_link_is_shown_only_once),
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.error
                            )
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(url, fontSize = 13.sp, modifier = Modifier.weight(1f))
                                TextButton({ copyText(ctx, url) }, enabled = !busy) {
                                    Text(getString(R.string.copy))
                                }
                            }
                        }
                        Spacer(Modifier.height(8.dp))
                        if (publicLinks.isEmpty()) {
                            Text(
                                getString(R.string.no_public_links_for_this_item_yet),
                                fontSize = 13.sp,
                                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
                            )
                        }
                        publicLinks.forEach { l ->
                            // The field report: label + two dates + count
                            // wrapped against "Widerrufen" - the button is
                            // a picture and the texts shrink honestly.
                            Row(
                                Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        // The lock says the link wants a
                                        // password (section 14) - icon
                                        // plus the state in the words.
                                        if (l.hasPassword) {
                                            Icon(
                                                Icons.Default.Lock,
                                                contentDescription =
                                                    getString(R.string.public_locked),
                                                modifier = Modifier.size(14.dp),
                                                tint = MaterialTheme.colorScheme.primary
                                            )
                                            Spacer(Modifier.width(4.dp))
                                        }
                                        Text(
                                            (if (l.label.isNotBlank()) "${l.label} · " else "") +
                                                l.permissionNames.joinToString(", "),
                                            fontSize = 14.sp,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                    Text(
                                        listOf(
                                            if (l.expiryMode == "never") "Never"
                                            else l.expiresAt?.let {
                                                "Expires ${formatDate(it)}"
                                            } ?: "",
                                            l.lastAccessAt?.let {
                                                "Last used ${formatDate(it)}"
                                            } ?: "Never used",
                                            "${l.downloadCount} downloads"
                                        ).filter { it.isNotBlank() }.joinToString(" · "),
                                        fontSize = 12.sp,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                        color =
                                            MaterialTheme.colorScheme.onSurface.copy(alpha = 0.65f)
                                    )
                                }
                                IconButton(
                                    { revokePublic(single.id, l.id) },
                                    enabled = !busy
                                ) {
                                    Icon(
                                        Icons.Default.Delete,
                                        contentDescription = getString(R.string.revoke),
                                        tint = MaterialTheme.colorScheme.error,
                                        modifier = Modifier.size(20.dp)
                                    )
                                }
                            }
                        }
                    }
                }
                notice?.let {
                    Spacer(Modifier.height(8.dp))
                    Text(it, color = MaterialTheme.colorScheme.error, fontSize = 13.sp)
                }
                Spacer(Modifier.height(16.dp))
            }
        }
        shareDialog?.let { ShareDialogUi(it, rows) }
    }

    /** The two TOFU states and the web's no-key warning (app.js). */
    @Composable
    private fun ShareDialogUi(d: ShareDialog, rows: List<Row>) {
        when (d) {
            is ShareDialog.FirstUse -> AlertDialog(
                onDismissRequest = { shareDialog = null },
                title = { Text(getString(R.string.first_time_with_1, d.user)) },
                text = {
                    Text(
                        getString(R.string.compare_this_fingerprint_with_1_out_of_band_before_you_trust, d.user, formatFingerprint(d.fp))
                    )
                },
                confirmButton = {
                    // The field report: a long localized action plus
                    // Cancel share one non-wrapping row - stacked, so
                    // each label gets the line.
                    Column {
                        TextButton({
                            rememberPeer(d.user, d.fp)
                            shareDialog = null
                            doSealShare(rows, d.user, d.pub, d.mask)
                        }) { Text(getString(R.string.matches_share)) }
                        TextButton({ shareDialog = null }) {
                            Text(getString(R.string.cancel_4))
                        }
                    }
                }
            )
            is ShareDialog.Changed -> AlertDialog(
                onDismissRequest = { shareDialog = null },
                title = { Text(getString(R.string.fingerprint_changed)) },
                text = {
                    Text(
                        getString(R.string.the_key_for_1_is_different_from_the_one_you_trusted_before_n, d.user, formatFingerprint(d.old), formatFingerprint(d.fp))
                    )
                },
                confirmButton = {
                    Column {
                        TextButton({
                            rememberPeer(d.user, d.fp)
                            shareDialog = null
                            doSealShare(rows, d.user, d.pub, d.mask)
                        }) { Text(getString(R.string.verified_share_anyway)) }
                        TextButton({ shareDialog = null }) {
                            Text(getString(R.string.cancel_3))
                        }
                    }
                }
            )
            is ShareDialog.NoKey -> AlertDialog(
                onDismissRequest = { shareDialog = null },
                title = { Text(getString(R.string.s_1_has_no_keys, d.user)) },
                text = {
                    Text(
                        getString(R.string.this_account_cannot_read_anything_encrypted_a_plaintext_file)
                    )
                },
                confirmButton = {
                    Column {
                        TextButton({
                            shareDialog = null
                            doSealShare(rows, d.user, null, d.mask)
                        }) { Text(getString(R.string.share_plaintext_anyway)) }
                        TextButton({ shareDialog = null }) {
                            Text(getString(R.string.cancel_2))
                        }
                    }
                }
            )
        }
    }

    private fun togglePerm(bit: Int) {
        sharePerms = if (bit in sharePerms) sharePerms - bit else sharePerms + bit
    }

    /** The S3b preview: a top bar with back, name and - for an
     *  encrypted file the owner holds - the S4c rotate entry. */
    @Composable
    private fun PreviewUi(p: Preview) {
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                // The field report: back + Edit + Rotate left the file
                // name a sliver - all three become pictures (the
                // toolbar's lesson), the name keeps an ellipsis.
                IconButton({ preview = null }) {
                    Icon(
                        Icons.AutoMirrored.Filled.ArrowBack,
                        contentDescription = getString(R.string.u2190_back),
                        modifier = Modifier.size(20.dp)
                    )
                }
                Text(
                    p.row.name,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    fontWeight = FontWeight.Medium
                )
                if (p.kind == Kind.TEXT && p.allowRotate) {
                    IconButton({ openEditor(p.row) }, enabled = !busy) {
                        Icon(
                            Icons.Default.Edit,
                            contentDescription = getString(R.string.edit),
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
                if (p.allowRotate && p.row.encVersion > 0 && !p.row.isDir && p.row.ownerId == myId) {
                    IconButton({ rotateConfirm = true }, enabled = !busy) {
                        Icon(
                            Icons.Default.Refresh,
                            contentDescription = getString(R.string.rotate_2),
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
                if (busy) {
                    CircularProgressIndicator(
                        Modifier.width(16.dp).height(16.dp), strokeWidth = 2.dp
                    )
                }
            }
            when (p.kind) {
                Kind.IMAGE -> Box(
                    Modifier.fillMaxSize().padding(8.dp)
                        // The gallery gesture: sideways steps through the
                        // folder's previewables (the web's arrows as a
                        // gesture), down closes - next to the ← button
                        // and the system back, the exit a swiped view
                        // needs. Axis is locked after the touch slop so
                        // a diagonal flick picks one direction only.
                        .pointerInput(p.row.id) {
                            val minSwipe = 48.dp.toPx()
                            var accX = 0f
                            var accY = 0f
                            var axis = 0 // 0 undecided, 1 across, 2 down
                            detectDragGestures(
                                onDragStart = {
                                    accX = 0f
                                    accY = 0f
                                    axis = 0
                                },
                                onDrag = { change, drag ->
                                    change.consume()
                                    accX += drag.x
                                    accY += drag.y
                                    if (axis == 0 &&
                                        (abs(accX) > viewConfiguration.touchSlop ||
                                            abs(accY) > viewConfiguration.touchSlop)
                                    ) {
                                        axis = if (abs(accX) > abs(accY)) 1 else 2
                                    }
                                },
                                onDragEnd = {
                                    when {
                                        axis == 1 && accX <= -minSwipe -> swipePreview(1)
                                        axis == 1 && accX >= minSwipe -> swipePreview(-1)
                                        axis == 2 && accY >= minSwipe -> {
                                            preview = null
                                            rotateConfirm = false
                                        }
                                    }
                                }
                            )
                        },
                    contentAlignment = Alignment.Center
                ) {
                    Image(
                        bitmap = p.bitmap!!.asImageBitmap(),
                        contentDescription = p.row.name,
                        modifier = Modifier.fillMaxSize(),
                        contentScale = ContentScale.Fit
                    )
                }
                Kind.PDF -> {
                    val pages = p.pages ?: emptyList()
                    var page by remember(p) { mutableStateOf(0) }
                    Column(Modifier.fillMaxSize()) {
                        Box(
                            Modifier.weight(1f).padding(8.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            if (pages.isNotEmpty()) {
                                Image(
                                    bitmap = pages[page.coerceIn(0, pages.lastIndex)]
                                        .asImageBitmap(),
                                    contentDescription =
                                        "${p.row.name}, page ${page + 1} von ${pages.size}",
                                    modifier = Modifier.fillMaxSize(),
                                    contentScale = ContentScale.Fit
                                )
                            }
                        }
                        Row(
                            Modifier.fillMaxWidth()
                                .padding(horizontal = 8.dp, vertical = 4.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            TextButton(
                                { page = (page - 1).coerceAtLeast(0) },
                                enabled = page > 0
                            ) { Text(getString(R.string.u2190)) }
                            val label =
                                if (p.pdfTotal > pages.size) "${page + 1} / ${p.pdfTotal}+ (first ${pages.size})"
                                else "${page + 1} / ${pages.size}"
                            Text(
                                label,
                                fontSize = 14.sp,
                                modifier = Modifier.padding(horizontal = 12.dp)
                            )
                            TextButton(
                                { page = (page + 1).coerceAtMost(pages.lastIndex) },
                                enabled = page < pages.lastIndex
                            ) { Text(getString(R.string.u2192)) }
                        }
                    }
                }
                Kind.VIDEO -> AndroidView(
                    factory = { ctx ->
                        VideoView(ctx).apply {
                            val controls = MediaController(ctx)
                            controls.setAnchorView(this)
                            setMediaController(controls)
                        }
                    },
                    update = { vv ->
                        // Recomposition must not restart the film - the
                        // path doubles as the change tag, like the HTML
                        // view does with its source.
                        if (vv.tag != p.mediaPath) {
                            vv.tag = p.mediaPath
                            vv.setVideoPath(p.mediaPath)
                            vv.start()
                        }
                    },
                    onRelease = { vv -> vv.stopPlayback() },
                    modifier = Modifier.fillMaxSize()
                )
                Kind.AUDIO -> {
                    val player = remember(p.mediaPath) {
                        MediaPlayer().apply {
                            setDataSource(p.mediaPath)
                            prepareAsync()
                        }
                    }
                    var playing by remember(p.mediaPath) { mutableStateOf(false) }
                    var ready by remember(p.mediaPath) { mutableStateOf(false) }
                    var pos by remember(p.mediaPath) { mutableStateOf(0) }
                    DisposableEffect(p.mediaPath) {
                        player.setOnPreparedListener { ready = true }
                        player.setOnCompletionListener { playing = false }
                        onDispose {
                            try {
                                player.release()
                            } catch (_: Throwable) {
                            }
                        }
                    }
                    LaunchedEffect(playing, ready) {
                        while (playing && ready) {
                            pos = player.currentPosition
                            kotlinx.coroutines.delay(500)
                        }
                    }
                    Column(
                        Modifier.fillMaxSize().padding(24.dp),
                        verticalArrangement = Arrangement.Center,
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            p.row.name,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Spacer(Modifier.height(18.dp))
                        TextButton({
                            if (playing) player.pause() else player.start()
                            playing = !playing
                        }, enabled = ready) {
                            Text(if (playing) "⏸" else "▶", fontSize = 30.sp)
                        }
                        Spacer(Modifier.height(12.dp))
                        Slider(
                            value = pos.toFloat(),
                            onValueChange = {
                                pos = it.toInt()
                                if (ready) player.seekTo(it.toInt())
                            },
                            valueRange = 0f..(if (ready) player.duration else 1).toFloat(),
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
                Kind.HTML -> AndroidView(
                    factory = { ctx ->
                        WebView(ctx).apply {
                            // The web previews HTML in a sandboxed iframe
                            // with scripts off (app.js sets sandbox="");
                            // a WebView's default is scripts off too, and
                            // this makes the rest match: no network, no
                            // file or content access - a previewed page
                            // can render, nothing more.
                            settings.javaScriptEnabled = false
                            settings.blockNetworkLoads = true
                            settings.allowFileAccess = false
                            settings.allowContentAccess = false
                            // No viewport meta in the file is no reason
                            // to lay out at desktop width: fit the
                            // width, let the pinch zoom.
                            settings.useWideViewPort = false
                            settings.loadWithOverviewMode = true
                            settings.setSupportZoom(true)
                            settings.builtInZoomControls = true
                            settings.displayZoomControls = false
                            isHorizontalScrollBarEnabled = false
                        }
                    },
                    update = { wv ->
                        // Recomposition must not reload the page - that
                        // would reset the scroll position - so the
                        // source doubles as the change tag.
                        if (wv.tag != p.text) {
                            wv.tag = p.text
                            wv.loadDataWithBaseURL(
                                null, p.text ?: "", "text/html", "utf-8", null
                            )
                        }
                    },
                    onRelease = { wv -> wv.destroy() },
                    modifier = Modifier.fillMaxSize()
                )
                else -> SelectionContainer {
                    Text(
                        p.text ?: "",
                        modifier = Modifier.fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(16.dp),
                        fontSize = 14.sp,
                        fontFamily = FontFamily.Monospace
                    )
                }
            }
        }
        if (rotateConfirm) {
            AlertDialog(
                onDismissRequest = { rotateConfirm = false },
                title = { Text(getString(R.string.rotate_the_key)) },
                text = {
                    Text(
                        getString(R.string.s_1_gets_a_fresh_content_key_and_the_old_versions_drop_with, p.row.name)
                    )
                },
                confirmButton = {
                    TextButton({
                        rotateConfirm = false
                        rotateFile(p.row)
                    }) { Text(getString(R.string.rotate)) }
                },
                dismissButton = {
                    TextButton({ rotateConfirm = false }) { Text(getString(R.string.cancel)) }
                }
            )
        }
    }

    private fun formatSize(bytes: Long): String = when {
        bytes >= 1_073_741_824L -> "%.1f GB".format(bytes / 1_073_741_824.0)
        bytes >= 1_048_576L -> "%.1f MB".format(bytes / 1_048_576.0)
        bytes >= 1_024L -> "%.1f KB".format(bytes / 1_024.0)
        else -> "$bytes B"
    }
}
