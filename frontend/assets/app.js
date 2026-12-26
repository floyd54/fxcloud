(function () {
  "use strict";

  const rowsEl = document.getElementById("file-rows");
  const breadcrumbEl = document.getElementById("breadcrumb");
  const fileInput = document.getElementById("file-input");
  const folderInput = document.getElementById("folder-input");
  const dropzone = document.getElementById("dropzone");

  // Current folder id (null == root).
  let currentParent = null;
  // Trash mode: the listing shows the caller's trashed roots instead of a
  // folder; restore / delete-permanently replace the file actions.
  let trashView = false;
  // Viewer's permission mask in the current folder (root is always full).
  let currentPerms = 31;
  // Known permission masks per folder id (learned from listings/info calls).
  const folderPerms = {};
  // Known owner ids per folder id, for the same reason: an encrypted upload
  // has to know whose tree it is about to write into (see uploadTree).
  const folderOwner = {};
  // Folders we have seen to contain (or be an ancestor of) an encrypted row.
  // A copy of one of these is refused server-side - a new row id cannot
  // carry the old key record - so this is what lets the dialog explain that
  // before the round trip.
  const folderHasEnc = {};
  // The signed-in user's id (to tell own items from shared ones).
  let meId = null;
  // The signed-in username, handed to the encryption module for the
  // recovery-key file's header.
  let meName = null;
  // The last /api/me payload, shown in the settings dialog (account facts)
  // and updated in place when a setting is saved.
  let meData = null;
  // The groups I belong to (GET /api/groups): the root listing's badges,
  // the "new group folder" picker, and the key distribution's manager gate
  // (role 1 = manager, crate::sharing::ROLE_MANAGER).
  let myGroups = [];
  const GROUP_MANAGER = 1;
  // The top-level group folder whose keys are being distributed right now.
  let distribEntry = null;
  let distribGroupId = null;

  // My groups, for the badges and pickers above. A failed list is not fatal:
  // the file side keeps working, just without group affordances.
  async function loadMyGroups() {
    try {
      myGroups = await api("/api/groups").then((r) => r.json());
    } catch (_) {
      myGroups = [];
    }
  }

  // Multi-selection: id -> entry, as shown in the current listing.
  const selected = new Map();
  // The current listing (for "select all" and shift-click ranges) and the
  // position of the last checkbox the user toggled.
  let currentEntries = [];
  let lastCheckIndex = null;

  // Column sort for the file list. `key` is one of name / size / date and
  // `dir` one of asc / desc. Folders stay grouped first - the same rule the
  // server applies (ORDER BY is_dir DESC) - so the key only orders within the
  // folder group and within the file group. The default matches the server's
  // own order (name, ascending), so the first paint looks unchanged until a
  // header is clicked. Sorting is purely local: the listing is already
  // loaded, so toggling a header re-renders it instead of refetching.
  let sortState = { key: "name", dir: "asc" };
  // Direction a first click on a column picks (later clicks just toggle):
  // names read A-Z, sizes biggest-first and dates newest-first, which is what
  // each column is normally opened for.
  const SORT_FIRST_DIR = { name: "asc", size: "desc", date: "desc" };

  // Whether entries whose name starts with a dot (the Unix "hidden" marker)
  // are shown. Off at first, and remembered in localStorage like the peer
  // fingerprints below - a display preference, nothing sensitive. The raw
  // (unfiltered) listing of the current view is kept so the toggle and the
  // sort can both repaint it without a refetch.
  const HIDDEN_KEY = "fxcloud.showHidden";
  let showHidden = false;
  try {
    showHidden = localStorage.getItem(HIDDEN_KEY) === "1";
  } catch (_) {
    /* private mode: the preference then lasts for this tab only */
  }
  let rawEntries = [];

  // Nextcloud-style permission bits.
  const PERM_READ = 1, PERM_UPDATE = 2, PERM_CREATE = 4, PERM_DELETE = 8,
        PERM_SHARE = 16, PERM_ALL = 31;

  // Office editing (concepts/office.md): the server parks the engine's base
  // URL in a data attribute at page render, so this is one attribute read
  // instead of a round trip - and with the feature unconfigured it is the
  // empty string, which turns every office affordance off (decision 3).
  const OFFICE_URL = document.documentElement.getAttribute("data-office") || "";
  // Extensions the engines can open (the server maps them to word/cell/
  // slide; csv stays in the built-in text editor on purpose).
  const OFFICE_EXT = ["doc", "docx", "odt", "rtf", "xls", "xlsx", "ods", "ppt", "pptx", "odp"];

  /** An office file this instance could open (type fits, not a folder). */
  function officeFile(entry) {
    if (!OFFICE_URL || entry.is_dir) return false;
    const dot = entry.name.lastIndexOf(".");
    if (dot < 0) return false;
    return OFFICE_EXT.indexOf(entry.name.slice(dot + 1).toLowerCase()) >= 0;
  }

  /** Offer the office editor only where the server would accept the mint:
   *  an engine configured, a plaintext row (the engine never sees
   *  ciphertext - written as a negation, the legacy row-click refusal has
   *  its own suite pin), and UPDATE (no viewer mode in v1 - decision 11). */
  function canOffice(entry, perms) {
    return (
      officeFile(entry) &&
      !(entry.enc_version > 0) &&
      (perms & PERM_UPDATE) !== 0
    );
  }

  // ---------- helpers ----------
  // Shorthand for the dictionary in i18n.js (loaded before this file). A
  // function declaration on purpose: call sites pass one or two args.
  function t(key, params) {
    return globalThis.I18N ? globalThis.I18N.t(key, params) : key;
  }

  /** Locale for dates: the selected language decides, not the browser. */
  function dateLocale() {
    return globalThis.I18N ? globalThis.I18N.dateLocale() : undefined;
  }

  /**
   * Turn an error response into a message in the selected language. The
   * server sends a stable `code` (src/error.rs); the English `error` text
   * remains the fallback for a code this build does not know yet.
   */
  function errMessage(status, body) {
    if (body && body.code && t("err." + body.code) !== "err." + body.code) {
      var msg = t("err." + body.code, {
        used: body.used != null ? fmtBytes(body.used) : "",
        quota: body.quota != null ? fmtBytes(body.quota) : "",
        seconds: body.retry_after != null ? String(body.retry_after) : "",
      });
      return withReason(msg, body.code, body.error);
    }
    if (body && body.error) return body.error;
    return t("err.request_failed", { status });
  }

  /**
   * bad_request and conflict answers carry the actionable reason ("set
   * FXCLOUD_ORIGIN ...", which name already exists); the generic
   * translation must not hide it. The server prefixes the text with the
   * code again - drop that duplicate.
   */
  function withReason(msg, code, error) {
    if (!error || (code !== "bad_request" && code !== "conflict")) return msg;
    return msg + " " + String(error).replace(/^[a-z_]+: /, "");
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  function formatSize(bytes) {
    if (bytes === 0) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    const value = bytes / Math.pow(1024, i);
    return `${value.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
  }

  function formatDate(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toLocaleString(dateLocale(), {
      year: "numeric", month: "short", day: "numeric",
      hour: "2-digit", minute: "2-digit",
    });
  }

  // Functional icons are SVG, not emoji: an emoji needs a colour font on
  // the device, and the field report was a list of placeholder squares
  // (tofu) where the folder/file icons belong. One shape, every device.
  const ICON_SVG = {
    folder:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    file:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/></svg>',
    lock:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>',
    trash:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/></svg>',
    warn:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2 20h20z"/><path d="M12 10v5M12 17.5v.5"/></svg>',
    lock:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10 L7 7 A5 5 0 0 1 17 7 L17 10"/><rect x="5" y="10" width="14" height="10" rx="2"/></svg>',
  };

  function iconSvg(name, extraClass) {
    return (
      '<span class="icon' + (extraClass ? " " + extraClass : "") +
      '" aria-hidden="true">' + ICON_SVG[name] + "</span>"
    );
  }

  function iconFor(entry) {
    return entry.is_dir ? iconSvg("folder", "folder") : iconSvg("file");
  }

  async function api(url, options) {
    const res = await fetch(url, options);
    if (res.status === 401) {
      window.location.href = "/login";
      throw new Error("unauthorized");
    }
    if (!res.ok) {
      let message;
      try {
        const body = await res.json();
        message = errMessage(res.status, body);
      } catch (_) {
        message = t("err.request_failed", { status: res.status });
      }
      const err = new Error(message);
      // The status rides along so a caller can tell "404, nothing there"
      // (the share dialog's "no key to exchange with") from a real failure.
      err.status = res.status;
      throw err;
    }
    return res;
  }

  // ---------- rendering ----------
  // The root crumb is synthesized ("Home"/"Trash") and describes a view,
  // not a folder name, so it follows the language; every real folder keeps
  // the name the user gave it.
  function crumbLabel(crumb) {
    if (crumb.id != null) return crumb.name;
    if (crumb.name === "Home") return t("crumb.home");
    if (crumb.name === "Trash") return t("files.trash");
    return crumb.name;
  }

  function renderBreadcrumb(crumbs) {
    breadcrumbEl.innerHTML = "";
    crumbs.forEach((crumb, idx) => {
      const isLast = idx === crumbs.length - 1;
      if (idx > 0) {
        const sep = document.createElement("span");
        sep.className = "sep";
        sep.textContent = "›";
        breadcrumbEl.appendChild(sep);
      }
      if (isLast) {
        const cur = document.createElement("span");
        cur.className = "current";
        cur.textContent = crumbLabel(crumb);
        breadcrumbEl.appendChild(cur);
      } else {
        const a = document.createElement("a");
        a.textContent = crumbLabel(crumb);
        a.addEventListener("click", () => openFolder(crumb.id));
        breadcrumbEl.appendChild(a);
      }
    });
  }

  // Compare two entries for the current column sort. Folders always sort
  // before files (matching the server's `is_dir DESC`), then the chosen key
  // orders within that group, in the chosen direction.
  function compareEntries(a, b, key, dir) {
    if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1;
    let av, bv;
    if (key === "name") {
      // Case-insensitive, matching the server's COLLATE NOCASE.
      av = a.name.toLowerCase();
      bv = b.name.toLowerCase();
    } else if (key === "size") {
      // Folders are ordered by their subtree, files by their own size -
      // the same figures the Size column shows.
      av = a.is_dir ? (a.subtree_bytes || 0) : (a.size || 0);
      bv = b.is_dir ? (b.subtree_bytes || 0) : (b.size || 0);
    } else {
      // Date: the same column the view displays - deletion time while the
      // trash is open, modification time otherwise.
      const f = trashView ? "deleted_at" : "modified_at";
      av = Date.parse(a[f]) || 0;
      bv = Date.parse(b[f]) || 0;
    }
    if (av === bv) return 0;
    const cmp = av < bv ? -1 : 1;
    return dir === "asc" ? cmp : -cmp;
  }

  // Return a sorted copy of the listing (the input is left untouched so a
  // re-render can start from the order the server sent).
  function sortEntries(entries) {
    const key = sortState.key, dir = sortState.dir;
    return entries.slice().sort((a, b) => compareEntries(a, b, key, dir));
  }

  // Reflect the active column and direction on the header cells.
  function updateSortHeaders() {
    document.querySelectorAll("th.sortable").forEach((th) => {
      const active = th.dataset.sort === sortState.key;
      th.classList.toggle("active", active);
      th.classList.toggle("desc", active && sortState.dir === "desc");
    });
  }

  // Reflect the hidden-file preference on the toolbar toggle (highlighted
  // while dot-entries are visible).
  function setHiddenToggle() {
    const btn = document.getElementById("hidden-toggle");
    if (!btn) return;
    btn.classList.toggle("active", showHidden);
    btn.setAttribute("aria-pressed", String(showHidden));
  }

  // The grid view (Kachelansicht): thumbnail tiles from
  // /api/files/thumb, one tap between it and the table. The feedback
  // that started it: a sync dump of hundreds of images is
  // unreviewable at full size, and the endpoint's identity (id +
  // size) caches every tile forever. Encrypted rows stay icon tiles
  // - the server is key-blind - and clicking still opens the
  // lightbox's client-side decrypt.
  let viewMode = "list";
  try {
    viewMode = window.localStorage.getItem("fxcloud.view") || "list";
    if (!["list", "grid", "timeline"].includes(viewMode)) viewMode = "list";
  } catch (e) {
    /* private mode: the choice simply does not survive */
  }
  let timelineDesc = true;
  try {
    timelineDesc = window.localStorage.getItem("fxcloud.timeline") !== "asc";
  } catch (e) {
    /* private mode: the choice simply does not survive */
  }
  let lastEntries = [];

  // Encrypted rows decrypt client-side (the server is key-blind), so
  // their thumbnails pay the same bandwidth a review would: full
  // download, decrypt, canvas-downscale. The little JPEGs are cached
  // per page by id:size, and the loading is lazy (IntersectionObserver)
  // so only tiles a reviewer actually reaches cost anything.
  //
  // Field report ("thumbnails trickle in, the opened photo hangs at
  // 'Decrypting preview'"): a big folder flooded the browser's few
  // connections and the one decrypt worker with parallel full-file
  // downloads - the preview's own decrypt queued behind the pile, and a
  // re-render arriving mid-load asked for the same file twice. So: one
  // load per file no matter how many tiles ask (the cache holds the
  // promise, not just the result), a small concurrency cap, and the
  // queue pauses while a preview is open.
  const encThumbs = new Map();
  let thumbActive = 0;
  let previewActive = false;
  const thumbQueue = [];
  const THUMB_CONCURRENCY = 3;

  function thumbPump() {
    while (!previewActive && thumbActive < THUMB_CONCURRENCY && thumbQueue.length) {
      const job = thumbQueue.shift();
      thumbActive += 1;
      job().finally(() => {
        thumbActive -= 1;
        thumbPump();
      });
    }
  }

  function queueThumb(job) {
    thumbQueue.push(job);
    thumbPump();
  }

  const thumbObserver =
    typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver((entries) => {
          for (const e of entries) {
            if (e.isIntersecting) {
              thumbObserver.unobserve(e.target);
              if (typeof e.target.__thumbLoad === "function") e.target.__thumbLoad();
            }
          }
        })
      : null;

  async function encThumbUrl(entry) {
    const key = entry.id + ":" + entry.size;
    let promise = encThumbs.get(key);
    if (!promise) {
      promise = new Promise((resolve, reject) => {
        queueThumb(async () => {
          try {
            const blob = await FXEnc.previewBlob(entry);
            learnCaptureDate(entry, blob);
            const bmp = await createImageBitmap(blob);
            const scale = Math.min(1, 320 / Math.max(bmp.width, bmp.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(bmp.width * scale));
            canvas.height = Math.max(1, Math.round(bmp.height * scale));
            canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
            bmp.close();
            const out = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.8));
            resolve(URL.createObjectURL(out));
          } catch (e) {
            // A failure may be transient (a locked vault, a lost
            // connection): drop the memo so the next sighting retries.
            encThumbs.delete(key);
            reject(e);
          }
        });
      });
      encThumbs.set(key, promise);
    }
    return promise;
  }

  // The frame that says what a clip is: every gallery pulls one a little
  // way in (past the black intro, before the credits) and so do we -
  // the browser seeks, draws and shrinks. A plain clip streams (the
  // video element reads what it needs); an encrypted one plays from the
  // decrypted blob the review would download anyway.
  function videoThumbUrl(entry) {
    const key = entry.id + ":" + entry.size;
    let promise = encThumbs.get(key);
    if (!promise) {
      promise = new Promise((resolve, reject) => {
        queueThumb(async () => {
          try {
            resolve(await videoFrame(entry));
          } catch (e) {
            encThumbs.delete(key);
            reject(e);
          }
        });
      });
      encThumbs.set(key, promise);
    }
    return promise;
  }

  // Every wait in the frame job is bounded: one clip whose metadata or
  // pixels never arrive must not stall the serial queue behind it (field
  // report: "several videos in a row and it never goes on").
  function within(job, ms) {
    return Promise.race([job, new Promise((res) => setTimeout(res, ms))]);
  }

  async function videoFrame(entry) {
    const encrypted = entry.enc_version > 0;
    let objectUrl = null;
    if (encrypted) {
      const blob = await within(FXEnc.previewBlob(entry), 10000);
      if (!blob) throw new Error("no data");
      objectUrl = URL.createObjectURL(blob);
    }
    try {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.muted = true;
      v.src = objectUrl || "/api/files/preview?id=" + entry.id;
      await within(
        new Promise((res, rej) => {
          v.onloadedmetadata = () => res();
          v.onerror = () => rej(new Error("no metadata"));
        }),
        5000
      );
      if (!v.videoWidth) {
        // The codec wall (HEVC on most desktops): no frame will ever
        // decode here, and the tile keeps its honest placeholder
        // instead of a black square.
        throw new Error("codec");
      }
      // 20% in, capped at 10s - the usual gallery trick.
      const at = Math.min((v.duration || 0) * 0.2, 10);
      if (at > 0.05) {
        await within(
          new Promise((res) => {
            v.onseeked = () => res();
            try {
              v.currentTime = at;
            } catch (e) {
              res();
            }
          }),
          1500
        );
      }
      // A moved position is not a decoded frame (field report: black
      // tiles, twice). Only draw once the browser has actually PRESENTED
      // pixels: requestVideoFrameCallback fires exactly then (and it is a
      // one-shot - re-arm it while the frame is still not there). Without
      // that hook (Firefox), PLAY a moment: playback forces the decode
      // that a seek alone may not. If no frame ever arrives, the honest
      // answer is the placeholder, not a black square.
      const framed = await new Promise((res) => {
        let settled = false;
        const finish = (ok) => {
          if (settled) return;
          settled = true;
          v.pause();
          res(ok);
        };
        const arm = () => {
          v.requestVideoFrameCallback(() => {
            if (v.videoWidth && v.currentTime > 0.01) finish(true);
            else arm();
          });
        };
        if (v.requestVideoFrameCallback) {
          arm();
        } else {
          v.play().catch(() => {});
          v.addEventListener("timeupdate", () => finish(true), { once: true });
        }
        setTimeout(() => finish(false), 2500);
      });
      if (!framed) throw new Error("codec");
      const w = v.videoWidth || 320;
      const h = v.videoHeight || 180;
      const scale = Math.min(1, 320 / Math.max(w, h));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      canvas.getContext("2d").drawImage(v, 0, 0, canvas.width, canvas.height);
      v.removeAttribute("src");
      v.load();
      const out = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.8));
      return URL.createObjectURL(out);
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
  }

  // A tile that met the vault locked keeps its lock - and must pick its
  // thumbnail up the moment the vault opens (field report: a whole
  // encrypted folder of locks after the passphrase went in, while the
  // opened photo decrypted fine - the lightbox asks at click time, the
  // tile fired before the unlock). Re-rendering is cheap: the little
  // JPEGs are cached per page, only tiles that never loaded go looking
  // again.
  FXEnc.onChange((status) => {
    if (status === "unlocked" && viewMode !== "list" && lastEntries.length) {
      renderGrid(lastEntries);
    }
  });

  // What the decrypting side learns, it teaches: an encrypted row's
  // capture date exists only in the plaintext at hand, and once known it
  // belongs on the row - the timeline groups by it, here and in every
  // other browser. Fills only: a row that has a date keeps it.
  let learnTimer = 0;
  let learnLast = 0;
  // One regroup per burst of learned dates (trailing, at most one per
  // second) - never one per photo: a re-render per learned date is how
  // a folder's thumbnails doubled their downloads once.
  function scheduleRegroup() {
    const wait = Math.max(0, 1000 - (Date.now() - learnLast));
    clearTimeout(learnTimer);
    learnTimer = setTimeout(() => {
      learnLast = Date.now();
      if (viewMode === "timeline") renderGrid(lastEntries);
    }, wait);
  }
  function learnCaptureDate(entry, blob) {
    if (entry.taken_at || entry.is_dir || !entry.enc_version) return;
    FXEnc.captureDateFromBlob(blob).then((date) => {
      if (!date) return;
      entry.taken_at = date;
      api("/api/files/taken", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: entry.id, taken_at: date }),
      }).catch(() => {});
      scheduleRegroup();
    });
  }

  // The version in every tile URL: the thumbnail answer is immutable
  // for a year, so a browser that already fetched a tile would never see
  // a changed pipeline again (field report: crooked tiles surviving the
  // EXIF-rotation fix, because the URL was identical). Bump this
  // whenever the thumbnailer changes and every tile refetches once.
  const THUMB_V = 1;

  function buildTile(entry) {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "tile";
    // The thumbnail request is for plaintext images only (the server
    // is key-blind) - but a TILE is never gated on plaintext: the
    // icon case falls through to the lightbox's client-side decrypt.
    const needsIcon =
      entry.is_dir ||
      entry.enc_version > 0 ||
      previewKind(entry.name, entry.mime) !== "image";
    const isEncImage =
      !entry.is_dir && entry.enc_version > 0 &&
      previewKind(entry.name, entry.mime) === "image";
    const isVideo =
      !entry.is_dir && previewKind(entry.name, entry.mime) === "video";
    if (!needsIcon) {
      const img = document.createElement("img");
      img.loading = "lazy";
      img.alt = entry.name;
      img.src =
        "/api/files/thumb?id=" + entry.id +
        "&max=320&sz=" + entry.size + "&v=" + THUMB_V;
      tile.appendChild(img);
    } else {
      const icon = document.createElement("div");
      icon.className = "tile-icon";
      icon.innerHTML = entry.is_dir
        ? ICON_SVG.folder
        : entry.enc_version > 0 ? ICON_SVG.lock : ICON_SVG.file;
      tile.appendChild(icon);
      // An encrypted image - or any clip - swaps its icon for the real
      // thumbnail once the job lands (and stays an icon if it never
      // does - locked, undecodable, cancelled).
      if (isEncImage || isVideo) {
        tile.__thumbLoad = async () => {
          try {
            const url = await (isVideo ? videoThumbUrl(entry) : encThumbUrl(entry));
            const img = document.createElement("img");
            img.alt = entry.name;
            img.src = url;
            if (tile.firstChild) tile.replaceChild(img, tile.firstChild);
          } catch (e) {
            /* the lock tile is the honest fallback */
          }
        };
        if (thumbObserver) thumbObserver.observe(tile);
        else tile.__thumbLoad();
      }
    }
    // migrations/025: a blob whose checksum failed wears a warning -
    // corruption is shown, not quietly served.
    if (entry.hash_bad) {
      const bad = document.createElement("span");
      bad.className = "tile-broken";
      bad.title = t("row.damaged");
      bad.textContent = "\u26A0";
      tile.appendChild(bad);
    }
    const name = document.createElement("div");
    name.className = "tile-name";
    name.textContent = entry.name;
    tile.appendChild(name);
    // The row's own dispatch: folders open, previews open in the
    // lightbox, office rows open in the engine.
    tile.addEventListener("click", () => {
      const perms = permsOf(entry);
      if (!trashView && entry.is_dir) {
        openFolder(entry.id, perms);
      } else if (
        !trashView && (perms & PERM_READ) && previewKind(entry.name, entry.mime)
      ) {
        openPreview(entry);
      } else if (!trashView && canOffice(entry, perms)) {
        openOffice(entry);
      }
    });
    return tile;
  }

  // When a tile happened: the day a photo was taken or a video filmed
  // (its EXIF/container date, `taken_at`), falling back to the server's
  // change stamp. The capture date is the camera's zone-less wall time
  // and groups as recorded; the server stamp is UTC and converts to the
  // reader's timezone below.
  function whenOf(entry) {
    return entry.taken_at || entry.modified_at || "";
  }

  // The day a tile belongs to - the timeline's grouping key. Padded, so
  // the day keys also sort chronologically (the ordering is day first,
  // timestamp second - two clocks meet in one timeline).
  function dayKeyOf(iso) {
    const d = new Date(iso || "");
    if (isNaN(d)) return "";
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  }

  function formatDaySafe(iso) {
    const d = new Date(iso || "");
    if (isNaN(d)) return "";
    const loc = globalThis.I18N ? globalThis.I18N.dateLocale() : undefined;
    return d.toLocaleDateString(loc, {
      year: "numeric", month: "long", day: "numeric",
    });
  }

  function renderGrid(entries) {
    lastEntries = entries;
    const grid = document.getElementById("file-grid");
    const panel = document.querySelector(".panel");
    const isTiles = viewMode !== "list";
    // The dropdown carries the choice (the testers' wish: every view at
    // once instead of clicking through) - the code only mirrors it.
    document.getElementById("view-select").value = viewMode;
    // With nothing to show the table keeps its empty-state message.
    grid.style.display = isTiles && entries.length ? "" : "none";
    panel.style.display = isTiles && entries.length ? "none" : "";
    if (!isTiles || !entries.length) return;
    grid.innerHTML = "";
    if (viewMode === "timeline") {
      // The timeline: the same tiles, ordered by date and grouped
      // under the day - the review view for a camera dump. Newest
      // first is the default; the button flips it.
      const order = document.createElement("button");
      order.type = "button";
      order.className = "tile-day tile-day-btn";
      order.dataset.i18n = timelineDesc ? "timeline.newest" : "timeline.oldest";
      order.textContent = t(order.dataset.i18n);
      order.addEventListener("click", () => {
        timelineDesc = !timelineDesc;
        try {
          window.localStorage.setItem(
            "fxcloud.timeline", timelineDesc ? "desc" : "asc"
          );
        } catch (e) {
          /* private mode: the choice simply does not survive */
        }
        renderGrid(lastEntries);
      });
      grid.appendChild(order);
      const timelineKeyOf = (e) => dayKeyOf(whenOf(e)) + " " + whenOf(e);
      const list = entries.slice().sort((a, b) => {
        const ka = timelineKeyOf(a);
        const kb = timelineKeyOf(b);
        return timelineDesc ? (ka < kb ? 1 : ka > kb ? -1 : 0) : ka < kb ? -1 : ka > kb ? 1 : 0;
      });
      let lastDay = null;
      for (const entry of list) {
        const when = whenOf(entry);
        const day = dayKeyOf(when);
        if (day !== lastDay) {
          lastDay = day;
          const h = document.createElement("div");
          h.className = "tile-day";
          h.textContent = formatDaySafe(when) || "-";
          grid.appendChild(h);
        }
        grid.appendChild(buildTile(entry));
      }
      return;
    }
    for (const entry of entries) {
      grid.appendChild(buildTile(entry));
    }
  }

  function renderRows(entries, opts) {
    rawEntries = entries; // the unfiltered listing, for the toggle and sort to repaint
    rowsEl.innerHTML = "";
    // Drop dot-entries unless the toggle is on, then sort what is left, so
    // both rules apply together. `currentEntries` therefore holds exactly
    // what is on screen: selection and the row index handed to shift-select
    // match the rows the user can actually see.
    entries = showHidden ? entries : entries.filter((e) => !e.name.startsWith("."));
    // Search results keep the server's order (name matches before text
    // matches - concepts/search.md decision 10); a folder keeps the
    // view's sort.
    if (!(opts && opts.keepOrder)) entries = sortEntries(entries);
    entries = sortEntries(entries);
    currentEntries = entries;
    if (entries.length === 0) {
      if (rawEntries.length > 0) {
        // Everything in here is hidden - explain instead of claiming the
        // folder is empty (empty.hidden2 carries the <b> emphasis, so it
        // goes in as HTML like the markup around it).
        rowsEl.innerHTML =
          '<tr><td colspan="5"><div class="empty">' +
          t("empty.hidden1") + "<br/>" + t("empty.hidden2") +
          "</div></td></tr>";
        return;
      }
      rowsEl.innerHTML = trashView
        ? '<tr><td colspan="5"><div class="empty"><div class="big">' + ICON_SVG.trash + "</div>" +
          t("empty.trash") + "</div></td></tr>"
        : '<tr><td colspan="5"><div class="empty"><div class="big">' + ICON_SVG.folder + "</div>" +
          t("empty.folder1") + "<br/>" + t("empty.folder2") + "</div></td></tr>";
      return;
    }

    entries.forEach((entry, index) => {
      const tr = document.createElement("tr");
      tr.dataset.id = String(entry.id);
      if (selected.has(entry.id)) tr.classList.add("selected");
      // Learn folder ownership while we are already looking at the row: an
      // encrypted upload into a subtree we do not own must stay plaintext,
      // because the wrapper is this account's root key.
      if (entry.is_dir && entry.owner_id != null) folderOwner[entry.id] = entry.owner_id;

      // Selection checkbox; Shift+click extends over a range of rows.
      const checkTd = document.createElement("td");
      checkTd.className = "check-col";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = selected.has(entry.id);
      box.title = t("row.select");
      box.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleRowSelection(entry, index, box.checked, e.shiftKey);
      });
      checkTd.appendChild(box);

      const nameTd = document.createElement("td");
      nameTd.innerHTML =
        '<div class="name-cell">' + iconFor(entry) +
        '<div><div>' + escapeHtml(entry.name) +
        (entry.owner_name
          ? ' <span class="shared-badge">↔ ' + escapeHtml(entry.owner_name) + "</span>"
          : "") +
        // A group folder wears its group's name, so a personal folder of the
        // same name at the root stays tellable apart (concepts/groups.md
        // section 3 allows both; the badge is what tells them).
        (entry.group_name
          ? ' <span class="group-badge" title="' + escapeHtml(t("group.badge")) +
            '">' + escapeHtml(entry.group_name) + "</span>"
          : "") +
        (entry.enc_version > 0
          ? ' <span class="enc-mark" title="' + escapeHtml(t("row.encTitle")) +
            '">&#128274;</span>'
          : "") +
        (entry.hash_bad
          ? ' <span class="enc-mark broken-mark" title="' +
            escapeHtml(t("row.damaged")) + '">' + ICON_SVG.warn + "</span>"
          : "") +
        '<div class="meta-mobile">' +
        (entry.is_dir ? t("row.folder") : formatSize(entry.size)) + " · " +
        formatDate(entry.modified_at) + "</div></div></div></div>";

      const sizeTd = document.createElement("td");
      sizeTd.className = "size-col";
      if (entry.is_dir) {
        sizeTd.textContent =
          entry.subtree_bytes != null ? formatSize(entry.subtree_bytes) : "—";
      } else {
        sizeTd.textContent = formatSize(entry.size);
      }

      const dateTd = document.createElement("td");
      dateTd.className = "date-col";
      if (trashView) {
        dateTd.textContent = formatDate(entry.deleted_at);
        if (entry.purge_at) {
          dateTd.title = t("row.purgeOn", { date: formatDate(entry.purge_at) });
        }
      } else {
        dateTd.textContent = formatDate(entry.modified_at);
      }

      const actionsTd = document.createElement("td");
      actionsTd.className = "actions-col";

      const perms = permsOf(entry);
      const isOwner = entry.owner_id === meId;

      // Single "⋮" button; all actions live in a popup menu.
      const kebab = document.createElement("button");
      kebab.type = "button";
      kebab.className = "kebab";
      kebab.title = t("row.actions");
      kebab.textContent = "⋮";
      kebab.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleRowMenu(kebab, entry, perms, isOwner);
      });
      actionsTd.appendChild(kebab);

      tr.appendChild(checkTd);
      tr.appendChild(nameTd);
      tr.appendChild(sizeTd);
      tr.appendChild(dateTd);
      tr.appendChild(actionsTd);

      if (!trashView && entry.is_dir) {
        tr.addEventListener("click", () => openFolder(entry.id, perms));
      } else if (!trashView && (perms & PERM_READ) && previewKind(entry.name, entry.mime)) {
        // Browser-viewable files open in the lightbox directly, encrypted
        // rows included since phase 2 (ENCRYPTION.md 12): openPreview
        // decrypts those into an in-memory blob URL first, so ciphertext
        // never reaches <img>/<iframe>. Rows whose kind this browser cannot
        // render stay inert on click; Download decrypts them to disk.
        tr.classList.add("previewable");
        tr.addEventListener("click", () => openPreview(entry));
      } else if (!trashView && canOffice(entry, perms)) {
        // Office files open in the engine's editor overlay; without an
        // engine configured `canOffice` is always false and the row stays
        // inert exactly as before (concepts/office.md decision 3).
        tr.classList.add("previewable");
        tr.addEventListener("click", () => openOffice(entry));
      }

      rowsEl.appendChild(tr);
    });
    renderGrid(entries);
  }

  // ---------- selection (multi-select) ----------
  function permsOf(entry) {
    return entry.permissions == null ? PERM_ALL : entry.permissions;
  }

  function setSelected(entry, on) {
    if (on) selected.set(entry.id, entry);
    else selected.delete(entry.id);
  }

  function toggleRowSelection(entry, index, checked, shift) {
    if (shift && lastCheckIndex != null) {
      // Shift+click: apply the new state to everything between the two rows.
      const from = Math.min(lastCheckIndex, index);
      const to = Math.max(lastCheckIndex, index);
      for (let i = from; i <= to; i++) setSelected(currentEntries[i], checked);
    } else {
      setSelected(entry, checked);
    }
    lastCheckIndex = index;
    syncSelectionUi();
  }

  function clearSelection() {
    selected.clear();
    lastCheckIndex = null;
    syncSelectionUi();
  }

  // Selected items an action is allowed to touch (per-entry permission bits).
  function eligible(pred) {
    return [...selected.values()].filter(pred);
  }

  function syncSelectionUi() {
    for (const tr of rowsEl.querySelectorAll("tr[data-id]")) {
      const on = selected.has(Number(tr.dataset.id));
      tr.classList.toggle("selected", on);
      const box = tr.querySelector(".check-col input");
      if (box) box.checked = on;
    }

    // Header checkbox: checked when all rows are in, indeterminate when some.
    const all = document.getElementById("select-all");
    const count = currentEntries.filter((e) => selected.has(e.id)).length;
    all.checked = currentEntries.length > 0 && count === currentEntries.length;
    all.indeterminate = count > 0 && count < currentEntries.length;

    updateBulkBar();
  }

  function updateBulkBar() {
    const bar = document.getElementById("bulkbar");
    bar.style.display = selected.size === 0 ? "none" : "";
    if (selected.size === 0) return;

    document.getElementById("bulk-count").textContent =
      selected.size === 1 ? t("bulk.one") : t("bulk.n", { n: selected.size });

    // The trash swaps the file actions for restore / delete permanently.
    const fileActions = ["bulk-download", "bulk-move", "bulk-copy", "bulk-share", "bulk-delete"];
    const trashActions = ["bulk-restore", "bulk-purge"];
    for (const id of fileActions) {
      document.getElementById(id).style.display = trashView ? "none" : "";
    }
    for (const id of trashActions) {
      document.getElementById(id).style.display = trashView ? "" : "none";
    }
    if (trashView) return;

    const enable = (id, can) => {
      document.getElementById(id).disabled = !can;
    };
    enable("bulk-download", eligible((e) => permsOf(e) & PERM_READ).length > 0);
    enable("bulk-move", eligible((e) => permsOf(e) & PERM_UPDATE).length > 0);
    enable("bulk-copy", eligible((e) => permsOf(e) & PERM_READ).length > 0);
    enable("bulk-share", eligible((e) => e.owner_id === meId).length > 0);
    enable("bulk-delete", eligible((e) => permsOf(e) & PERM_DELETE).length > 0);
  }

  // Show which items a batch skipped because the caller lacks the permission.
  function skippedNote(done) {
    const missing = selected.size - done;
    return missing > 0
      ? "\n\n" + t("batch.skipped", { missing, total: selected.size })
      : "";
  }

  // One failed batch item, in the selected language: the stable `code`
  // wins (i18n.js `err.*`) with the server's reason appended for
  // bad_request/conflict; the English text is the fallback for a code this
  // build does not know yet.
  function failureText(f) {
    if (f.code && t("err." + f.code) !== "err." + f.code) {
      var msg = t("err." + f.code, {
        used: f.used != null ? fmtBytes(f.used) : "",
        quota: f.quota != null ? fmtBytes(f.quota) : "",
      });
      return withReason(msg, f.code, f.error);
    }
    return f.error;
  }

  // Turn one batch response into user feedback (partial failures are normal).
  function reportOutcome(out) {
    if (!out || !out.failed || out.failed.length === 0) return;
    const lines = out.failed
      .slice(0, 8)
      .map((f) => `${f.name || "#" + f.id}: ${failureText(f)}`);
    alert(
      t("batch.failed", {
        failed: out.failed.length,
        n: out.failed.length + out.ok.length,
      }) +
        "\n\n" +
        lines.join("\n") +
        (out.failed.length > 8 ? "\n…" : "")
    );
  }

  // ---------- row action menu ----------
  let openMenu = null; // currently shown popup (with an ._owner button)

  function closeRowMenu() {
    if (openMenu) {
      openMenu.remove();
      openMenu = null;
    }
  }

  // ---------- decrypt in place (the mirror of the migration) ----------
  // The history rule runs both ways: encrypting drops the plaintext's
  // history (phase 4), decrypting drops the ciphertext's - its
  // versions would lose the key that lives on the row. One file at a
  // time, or a whole subtree through the tree endpoint.
  async function decryptRowInPlace(entry) {
    if (!(await FXEnc.requestKeys())) return;
    const plain = await FXEnc.previewBlob(entry);
    const res = await fetch(
      "/api/files/content?id=" + entry.id + "&enc=0&history=drop",
      {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        credentials: "same-origin",
        body: plain,
      }
    );
    if (!res.ok) throw new Error(await res.text());
  }

  /** Decrypt every encrypted file below a folder: one tree call, one
   *  walk, one PUT per file (sequential - the row write lock would
   *  serialize them anyway). */
  async function decryptSubtree(folderId) {
    if (!(await FXEnc.requestKeys())) return;
    const tree = await api("/api/search/tree").then((r) => r.json());
    const entries = tree.entries || [];
    const byParent = new Map();
    for (const e of entries) {
      if (e.parent_id == null) continue;
      const list = byParent.get(e.parent_id) || [];
      list.push(e);
      byParent.set(e.parent_id, list);
    }
    const stack = [folderId];
    const targets = [];
    while (stack.length) {
      const id = stack.pop();
      for (const child of byParent.get(id) || []) {
        if (child.is_dir) stack.push(child.id);
        else if (child.enc_version > 0) targets.push(child);
      }
    }
    for (const target of targets) {
      await decryptRowInPlace(target);
    }
    // The rows are plaintext now; their names stay as the folder
    // decides (the names-at-rest flag governs names, not content).
  }

  function toggleRowMenu(btn, entry, perms, isOwner) {
    if (openMenu && openMenu._owner === btn) {
      closeRowMenu();
      return;
    }
    closeRowMenu();

    const menu = document.createElement("div");
    menu.className = "row-menu";
    menu._owner = btn;

    // Context-sensitive items, gated by the viewer's permission mask.
    // Re-sharing (PERM_SHARE bit) needs cascading shares on the backend;
    // for now only the owner manages an item's shares.
    const items = [];
    if (trashView) {
      items.push([t("act.restore"), () => restoreTrashEntry(entry.id)]);
      items.push([t("bulk.purge"), () => purgeTrashEntry(entry.id), true]);
    } else {
      if (entry.is_dir) {
        items.push([t("act.open"), () => openFolder(entry.id, perms)]);
        if (perms & PERM_UPDATE) {
          items.push([
            t("enc.migrate.menu"),
            () => openMigrate(entry.id, t("enc.migrate.folder", { name: entry.name })),
          ]);
          // Re-key is an owner action (5.6/DECISION 4): only the owner
          // holds the parent chain and may swap existing key records.
          if (isOwner) {
            items.push([
              t("enc.rekey.menu"),
              () => openRekey(entry.id, t("enc.migrate.folder", { name: entry.name })),
            ]);
          }
          // Names at rest (N1): the flag toggles with a walk - wrap
          // first, flip after (N13); the server enforces owner/manager
          // the same way it does for the zone.
          items.push([
            t("names.menu", { state: entry.names_enc ? t("zone.on") : t("zone.off") }),
            () => openNamesWalk(entry),
          ]);
          items.push([
            t("zone.menu", { state: entry.enc_zone ? t("zone.on") : t("zone.off") }),
            () => toggleZone(entry),
          ]);
          // Known to hold encrypted rows (the listing's guard cache):
          // one walk, one PUT per file - the subtree's way back.
          if (folderHasEnc[entry.id]) {
            items.push([
              t("decrypt.menu"),
              () => {
                if (window.confirm(t("decrypt.confirm"))) {
                  decryptSubtree(entry.id)
                    .then(() => loadFiles(currentParent))
                    .catch((e) => alert(e.message));
                }
              },
            ]);
          }
        }
      }
      if (!entry.is_dir && (perms & PERM_READ)) {
        if (canOffice(entry, perms)) {
          // First item on purpose: for an office file this *is* the edit
          // action (concepts/office.md section 5).
          items.push([t("office.open"), () => openOffice(entry)]);
        }
        const entryKind = previewKind(entry.name, entry.mime);
        // Every renderable kind previews, encrypted rows included: the tab
        // decrypts one into a blob URL (phase 2, ENCRYPTION.md 12), so the
        // menu no longer splits by encryption state. Text keeps "Edit".
        if (entryKind) {
          items.push([
            entryKind === "text" ? t("act.edit") : t("act.preview"),
            () => openPreview(entry),
          ]);
        }
        items.push([t("bulk.download"), () => downloadFile(entry.id, entry.name, entry)]);
        items.push([t("versions.history"), () => openVersionsDialog(entry, perms)]);
      }
      // DECISION 5: a save never rotates the key - the owner rotates it
      // explicitly, history and all (versioning.md E2: one file key
      // lives across all versions, so the old ones cannot open again -
      // the confirm text says so before anything runs).
      if (!entry.is_dir && entry.enc_version > 0 && isOwner && (perms & PERM_UPDATE)) {
        items.push([
          t("enc.rotate.menu"),
          () => {
            if (window.confirm(t("enc.rotate.confirm", { name: entry.name }))) {
              openRotate(entry);
            }
          },
        ]);
        // The mirror of the migration: turn this row back into
        // plaintext (the server requires history=drop - the versions
        // would lose their key, exactly as encrypting dropped the
        // plaintext's).
        items.push([
          t("decrypt.menu"),
          () => {
            if (window.confirm(t("decrypt.confirm"))) {
              decryptRowInPlace(entry)
                .then(() => loadFiles(currentParent))
                .catch((e) => alert(e.message));
            }
          },
        ]);
      }
      if (isOwner) {
        items.push([t("bulk.share"), () => openShareDialog([entry])]);
      }
      // A group's top-level folder offers its key distribution to the
      // group's managers (concepts/groups.md section 5). The server is the
      // gate on the role; this only keeps the menu free of dead entries.
      if (
        entry.is_dir &&
        entry.owner_group_id != null &&
        entry.parent_id == null &&
        myGroups.some((g) => g.id === entry.owner_group_id && g.role === GROUP_MANAGER)
      ) {
        items.push([t("group.distribute"), () => openDistributeDialog(entry)]);
      }
      if (perms & PERM_UPDATE) {
        items.push([t("bulk.move"), () => openTransferDialog("move", [entry])]);
      }
      if (perms & PERM_READ) {
        items.push([t("bulk.copy"), () => openTransferDialog("copy", [entry])]);
      }
      if (perms & PERM_UPDATE) {
        items.push([t("act.rename"), () => renameEntry(entry.id, entry.name)]);
      }
      if (perms & PERM_DELETE) {
        items.push([t("bulk.delete"), () => deleteEntry(entry.id, entry.is_dir, entry.name), true]);
      }
    }

    for (const [label, fn, danger] of items) {
      const it = document.createElement("button");
      it.type = "button";
      it.className = "row-menu-item" + (danger ? " danger" : "");
      it.textContent = label;
      it.addEventListener("click", (e) => {
        e.stopPropagation();
        closeRowMenu();
        fn();
      });
      menu.appendChild(it);
    }

    document.body.appendChild(menu);
    // Anchor to the kebab, kept inside the viewport.
    const r = btn.getBoundingClientRect();
    menu.style.top = Math.min(r.bottom + 4, window.innerHeight - menu.offsetHeight - 8) + "px";
    const left = Math.min(r.right - menu.offsetWidth, window.innerWidth - menu.offsetWidth - 8);
    menu.style.left = Math.max(8, left) + "px";
    openMenu = menu;
  }

  /**
   * Flip a folder's encryption zone flag and refresh the listing, so the
   * menu label and every write gate see the new state at once.
   */
  async function toggleZone(entry) {
    try {
      await api("/api/files/zone", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: entry.id, flag: entry.enc_zone ? 0 : 1 }),
      });
      await loadFiles(currentParent);
    } catch (e) {
      alert(e.message);
    }
  }

  // Close the popup on outside clicks, Escape, and layout changes.
  document.addEventListener("click", closeRowMenu);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeRowMenu();
      closePreview();
    }
  });
  window.addEventListener("resize", closeRowMenu);
  window.addEventListener("scroll", closeRowMenu, true);

  // ---------- version history (concepts/versioning.md) ----------
  // One dialog per file: rows of time and size, with download always on and
  // restore/delete only for a viewer who holds UPDATE. Restoring exchanges
  // the bytes server-side, so the row list and the file listing both reload.

  let versionsEntry = null; // the file the dialog is open for
  let versionsPerms = 0; // its permission mask, for re-renders after a change

  function closeVersionsDialog() {
    document.getElementById("versions-modal").style.display = "none";
    versionsEntry = null;
    versionsPerms = 0;
  }

  async function openVersionsDialog(entry, perms) {
    versionsEntry = entry;
    versionsPerms = perms;
    document.getElementById("versions-title").textContent = t("versions.title1", {
      name: entry.name,
    });
    document.getElementById("versions-modal").style.display = "flex";
    await loadVersions();
  }

  async function loadVersions() {
    const list = document.getElementById("versions-list");
    if (!versionsEntry) return;
    list.textContent = "";
    try {
      const res = await api(
        "/api/files/versions?id=" + encodeURIComponent(versionsEntry.id)
      );
      const data = await res.json();
      const versions = data.versions || [];
      if (!versions.length) {
        const empty = document.createElement("p");
        empty.className = "passkey-empty";
        empty.textContent = t("versions.empty");
        list.appendChild(empty);
        return;
      }
      for (const v of versions) list.appendChild(versionRow(v));
    } catch (e) {
      const err = document.createElement("p");
      err.className = "passkey-empty";
      err.textContent = e.message;
      list.appendChild(err);
    }
  }

  function versionRow(v) {
    const row = document.createElement("div");
    row.className = "version-row";
    const meta = document.createElement("div");
    meta.className = "version-meta";
    const label = document.createElement("span");
    label.className = "version-time";
    label.textContent = formatDate(v.created_at);
    const sub = document.createElement("span");
    sub.className = "version-sub";
    sub.textContent = fmtBytes(v.size);
    meta.appendChild(label);
    meta.appendChild(sub);
    row.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "version-actions";
    const dl = document.createElement("button");
    dl.type = "button";
    dl.textContent = t("bulk.download");
    dl.addEventListener("click", () => downloadVersion(v.id));
    actions.appendChild(dl);
    if (versionsPerms & PERM_UPDATE) {
      const restore = document.createElement("button");
      restore.type = "button";
      restore.textContent = t("bulk.restore");
      restore.addEventListener("click", () => restoreVersion(v));
      actions.appendChild(restore);
      const drop = document.createElement("button");
      drop.type = "button";
      drop.className = "danger";
      drop.textContent = t("bulk.delete");
      drop.addEventListener("click", () => deleteVersion(v));
      actions.appendChild(drop);
    }
    row.appendChild(actions);
    return row;
  }

  // A download through navigation, not fetch: the answer is an attachment
  // stream with its own range support, so the browser's download machinery
  // takes it while this page stays exactly where it is.
  function downloadVersion(vid) {
    if (!versionsEntry) return;
    window.location.href =
      "/api/files/version/download?id=" +
      encodeURIComponent(versionsEntry.id) +
      "&vid=" +
      encodeURIComponent(vid);
  }

  async function restoreVersion(v) {
    if (!versionsEntry) return;
    if (!confirm(t("versions.restoreConfirm"))) return;
    try {
      await api(
        "/api/files/version/restore?id=" +
          encodeURIComponent(versionsEntry.id) +
          "&vid=" +
          encodeURIComponent(v.id),
        { method: "POST" }
      );
      // The exchange changed both sides: history is re-numbered and the
      // entry row (size, modified) is new, so both views reload.
      await loadVersions();
      await loadFiles(currentParent);
    } catch (e) {
      alert(e.message);
    }
  }

  async function deleteVersion(v) {
    if (!versionsEntry) return;
    if (!confirm(t("versions.deleteConfirm"))) return;
    try {
      await api(
        "/api/files/version?id=" +
          encodeURIComponent(versionsEntry.id) +
          "&vid=" +
          encodeURIComponent(v.id),
        { method: "DELETE" }
      );
      await loadVersions();
      await loadFiles(currentParent);
    } catch (e) {
      alert(e.message);
    }
  }

  // ---------- data loading ----------
  /** The server's own order, restored after decryption (N2/N8): a
   *  flagged listing arrives sorted by blob - the server sorts what it
   *  cannot read - which is no order a human asked for. Mirrors the
   *  server's sort_entries: folders first, then name, case-insensitive. */
  function sortByName(entries) {
    entries.sort((a, b) => {
      if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1;
      const x = a.name.toLowerCase();
      const y = b.name.toLowerCase();
      return x < y ? -1 : x > y ? 1 : 0;
    });
  }

  // The current folder's names-at-rest flag (concepts/names.md N1): the
  // crumb trail ends at the folder itself, so its last crumb carries the
  // answer the create and rename flows read.
  let currentNamesEnc = false;

  // ---------- folder README banner (Nextcloud style) ----------
  // loadFiles feeds it after the rows render. A locked encrypted README
  // is simply not shown: a header never prompts to unlock (the row's own
  // preview does that). The seq guards against a slower fetch outliving
  // a navigation into another folder.
  let readmeOpen = false;
  let readmeSeq = 0;

  function setReadmeOpen(open) {
    readmeOpen = open;
    document.getElementById("readme").classList.toggle("open", open);
    const head = document.getElementById("readme-toggle");
    head.setAttribute("aria-expanded", String(open));
    const more = head.querySelector(".readme-more");
    more.dataset.i18n = open ? "readme.less" : "readme.more";
    more.textContent = t(more.dataset.i18n);
    // "Show more" only where there IS more (field report: save the
    // space) - a banner that fits carries no affordance for an
    // expansion it does not need, in either state.
    const body = document.getElementById("readme-body");
    more.style.display =
      body.scrollHeight > body.clientHeight + 2 ? "" : "none";
  }

  async function loadReadme(entries) {
    const banner = document.getElementById("readme");
    const seq = ++readmeSeq;
    document.getElementById("readme-toggle").onclick = () =>
      setReadmeOpen(!readmeOpen);
    const entry = entries.find(
      (e) =>
        !e.is_dir && e.name.toLowerCase() === "readme.md" &&
        e.size > 0 && e.size <= 1024 * 1024
    );
    // Resolve fresh: the banner of the folder before this one never
    // survives into this one, whatever the outcome below.
    banner.hidden = true;
    if (!entry) return;
    try {
      let text;
      if (entry.enc_version > 0) {
        if (!FXEnc.unlocked()) return; // hidden, never a prompt
        text = await FXEnc.readText(entry);
      } else {
        text = await api(`/api/files/preview?id=${entry.id}`).then((r) => r.text());
      }
      if (seq !== readmeSeq) return; // another folder loaded meanwhile
      if (!text || text.length > 1024 * 1024) return;
      document.getElementById("readme-body").innerHTML = mdToHtml(text);
      readmeOpen = false;
      setReadmeOpen(false);
      banner.hidden = false;
    } catch (e) {
      // decoration only: no banner, no notice
    }
  }

  // The search (concepts/search.md): debounced, from two characters,
  // the results replace the listing until the field is cleared - and a
  // result behaves exactly like the file in its folder (the rows carry
  // the same dispatch). The server walks the tree; the caps, the
  // plaintext boundary and the name-first order live there, not here.
  let searchTimer = 0;
  let searchSeq = 0;
  let searchActive = false;
  // The regex mode is explicit (decision 12): a pill, never a guess
  // from the pattern's shape.
  let searchRegex = false;

  function clearSearch() {
    if (!searchActive) return;
    searchActive = false;
    loadFiles(currentParent).catch((e) => alert(e.message));
  }

  async function runSearch(q) {
    const seq = ++searchSeq;
    const mode = searchRegex ? "&mode=regex" : "";
    let res;
    let treeStamp = "";
    try {
      const raw = await api("/api/search?q=" + encodeURIComponent(q) + mode);
      treeStamp = raw.headers.get("X-Tree-Stamp") || "";
      res = await raw.json();
    } catch (e) {
      if (seq === searchSeq) {
        // A bad pattern answers with the regex crate's own words
        // (decision 11): show them, not a generic line.
        let msg = t("search.failed");
        try {
          const body = JSON.parse(String(e.message));
          if (body && body.error) msg = body.error;
        } catch (ignored) {
          /* not JSON - the generic line stays */
        }
        renderSearchNote(msg);
      }
      return;
    }
    if (seq !== searchSeq) return;
    const entries = res.entries || [];
    // Names at rest (N2): the server cannot match what it only stores
    // as a blob - decrypt what is decryptable here.
    await FXEnc.decryptNames(entries, null);

    // The index half (section 12): what the walk cannot see - encrypted
    // content and N3 names - answered locally from the account's own
    // ciphertext. Optional: any failure leaves the walk's answer alone,
    // and says why instead of failing silently (the field report: the
    // search "does not work" for encrypted words with no visible cause).
    let idxNames = [];
    let idxTexts = [];
    let idxPartial = false;
    let idxHint = "";
    if (FXEnc.unlocked()) {
      try {
        await ensureSearchIndex(treeStamp);
        const m = matchSearchIndex(q, searchRegex);
        idxNames = m.names;
        idxTexts = m.texts;
        idxPartial = !!(SearchIndex.plain && SearchIndex.plain.partial);
      } catch (e) {
        console.error("search index:", e);
        idxHint = t("search.indexFailed");
      }
    } else {
      idxHint = t("search.lockedHint");
    }

    // Name matches first, then text matches - one order, two sources,
    // deduplicated by id (a plaintext row can match in both).
    const seen = new Set();
    const merged = [];
    for (const src of [
      entries.filter((e) => e.match === "name"),
      idxNames,
      entries.filter((e) => e.match === "text"),
      idxTexts,
    ]) {
      for (const e of src) {
        if (seen.has(e.id)) continue;
        seen.add(e.id);
        merged.push(e);
      }
    }

    if (!merged.length) {
      renderSearchNote(t("search.empty"), idxHint);
      return;
    }
    renderSearchResults(merged, !!res.truncated, idxPartial, idxHint);
  }

  // ---------- the encrypted search index (concepts/search.md section 12) ----------
  // The client builds it (the whole readable tree plus the text it can
  // read), seals it under the account's root key, and the server stores
  // ciphertext it cannot read. Freshness is the stamp: a search carries
  // the tree's newest write, an older index rebuilds in the background
  // while this search uses what is loaded. The concept's per-write
  // increment is the refinement; the stamp is what makes a rebuild
  // correct on its own.
  const SearchIndex = {
    plain: null, // {v, partial, rows:[], texts:{}} once opened
    envelope: null, // the ciphertext, as the server gave it
    stamp: "", // the tree stamp of the last PUT/GET
    building: false,
  };
  const INDEX_TEXT_MAX = 1024 * 1024; // the server's scan rule, mirrored
  const INDEX_BUDGET = 10 * 1024 * 1024; // plaintext budget; the sealed blob stays under the server's 16 MiB

  /** One row's text: the server's `text` flag decides (one predicate),
   *  plaintext through the preview endpoint, encrypted through the
   *  vault. An unreadable file is not a build failure. */
  async function readIndexText(e) {
    try {
      if (e.enc_version > 0) return await FXEnc.readText(e);
      return await api("/api/files/preview?id=" + e.id).then((r) => r.text());
    } catch (err) {
      return null;
    }
  }

  async function fetchIndexEnvelope() {
    try {
      const r = await fetch("/api/search/index", { credentials: "same-origin" });
      if (!r.ok) return null;
      return {
        env: await r.text(),
        stamp: r.headers.get("X-Tree-Stamp") || "",
      };
    } catch (e) {
      return null;
    }
  }

  /** The plaintext index: the whole readable tree, plus the text of
   *  every text row within the budget (beyond it the index says so). */
  async function buildIndexPlain() {
    const tree = await api("/api/search/tree").then((r) => r.json());
    const rows = tree.entries || [];
    await FXEnc.decryptNames(rows, null);
    const texts = {};
    let used = 0;
    let partial = false;
    for (const e of rows) {
      if (!e.text || e.is_dir || e.size > INDEX_TEXT_MAX) continue;
      if (used + e.size > INDEX_BUDGET) {
        partial = true;
        break;
      }
      const text = await readIndexText(e);
      if (text != null) {
        texts[e.id] = text;
        used += e.size;
      }
    }
    return JSON.stringify({
      v: 1,
      built_at: Date.now(),
      partial: partial,
      rows: rows,
      texts: texts,
    });
  }

  /** Seal and store; the local copy stays usable even when the PUT is
   *  refused (too big for the server's ceiling - the session keeps
   *  searching, the server keeps nothing new). */
  async function rebuildSearchIndex(previousEnvelope) {
    const plain = await buildIndexPlain();
    // The seal works on bytes: a string's .buffer is undefined (the
    // field report - the build died silently and the index stayed
    // empty - was exactly this).
    const plainBytes = new TextEncoder().encode(plain);
    const env = await FXEnc.encryptIndex(plainBytes, previousEnvelope);
    SearchIndex.plain = JSON.parse(plain);
    SearchIndex.envelope = env;
    try {
      const r = await fetch("/api/search/index", {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        credentials: "same-origin",
        body: env,
      });
      if (r.ok) {
        const body = await r.json();
        SearchIndex.stamp = body.stamp || "";
      }
    } catch (e) {
      /* the local copy still answers this session */
    }
  }

  /** A usable index for this session: fetch it, build it when missing,
   *  rebuild in the background when the tree moved on. */
  async function ensureSearchIndex(treeStamp) {
    if (!FXEnc.unlocked() || SearchIndex.building) return;
    if (!SearchIndex.plain) {
      SearchIndex.building = true;
      try {
        const got = await fetchIndexEnvelope();
        if (got && got.env) {
          SearchIndex.envelope = got.env;
          SearchIndex.stamp = got.stamp;
          const bytes = await FXEnc.decryptIndex(got.env);
          SearchIndex.plain = JSON.parse(new TextDecoder().decode(bytes));
        } else {
          await rebuildSearchIndex(null);
        }
      } finally {
        SearchIndex.building = false;
      }
      return;
    }
    if (treeStamp && SearchIndex.stamp < treeStamp) {
      // Stale: rebuild behind this search (it answers from the loaded
      // copy); the next query sees the fresh one.
      SearchIndex.building = true;
      rebuildSearchIndex(SearchIndex.envelope)
        .catch(() => {})
        .finally(() => {
          SearchIndex.building = false;
        });
    }
  }

  /** Match a query against the loaded index: the walk's semantics
   *  (case-insensitive, unanchored; regex in JS). The walk's Rust
   *  validation already passed, and a JS-syntax surprise simply
   *  yields nothing here - the walk's answer stands. */
  function matchSearchIndex(q, regex) {
    const index = SearchIndex.plain;
    const names = [];
    const texts = [];
    if (!index) return { names: names, texts: texts };
    let lower = null;
    let re = null;
    if (regex) {
      try {
        re = new RegExp(q, "i");
      } catch (e) {
        return { names: names, texts: texts };
      }
    } else {
      lower = q.toLowerCase();
    }
    const nameHit = (s) => (regex ? re.test(s || "") : (s || "").toLowerCase().includes(lower));
    const contentHit = (s) => {
      if (regex) {
        const m = re.exec(s);
        return m ? { start: m.index, end: m.index + m[0].length } : null;
      }
      const at = s.toLowerCase().indexOf(lower);
      return at < 0 ? null : { start: at, end: at + lower.length };
    };
    for (const row of index.rows) {
      if (nameHit(row.name)) {
        names.push({ ...row, match: "name", snippet: null });
        continue;
      }
      if (!row.text || row.is_dir) continue;
      const hay = index.texts[row.id];
      if (!hay) continue;
      const at = contentHit(hay);
      if (at) texts.push({ ...row, match: "text", snippet: snippetAround(hay, at.start, at.end) });
    }
    return { names: names, texts: texts };
  }

  /** The match's context (the server's rule, ported): up to 80
   *  characters either side, never splitting a surrogate pair. */
  function snippetAround(text, start, end) {
    const clamp = (i) => {
      let k = Math.max(0, Math.min(i, text.length));
      // Never land between the halves of a surrogate pair.
      const c = text.charCodeAt(k);
      if (c >= 0xdc00 && c <= 0xdfff) k -= 1;
      return k;
    };
    const from = clamp(start - 80);
    const to = clamp(end + 80);
    return (from > 0 ? "..." : "") + text.slice(from, to) + (to < text.length ? "..." : "");
  }

  function renderSearchNote(msg, extra) {
    searchActive = true;
    rowsEl.innerHTML =
      '<tr><td colspan="5"><div class="empty">' + escapeHtml(msg) +
      (extra ? "<br/>" + escapeHtml(extra) : "") + "</div></td></tr>";
    currentEntries = [];
    renderGrid([]);
  }

  function renderSearchResults(entries, truncated, indexPartial, hint) {
    searchActive = true;
    renderRows(entries, { keepOrder: true });
    // The badge and the snippet ride on the rows the renderer just
    // built (matched by data-id).
    for (const e of entries) {
      const tr = rowsEl.querySelector('tr[data-id="' + e.id + '"]');
      if (!tr) continue;
      const wrap = tr.querySelector(".name-cell > div");
      if (!wrap) continue;
      const badge = document.createElement("span");
      badge.className = "match-badge";
      badge.textContent = e.match === "name" ? t("search.inName") : t("search.inText");
      if (wrap.children[0]) wrap.children[0].appendChild(badge);
      if (e.snippet) {
        const snip = document.createElement("div");
        snip.className = "match-snippet";
        snip.textContent = e.snippet;
        wrap.insertBefore(snip, wrap.children[1] || null);
      }
    }
    const notes = [];
    if (truncated) notes.push(t("search.truncated"));
    if (indexPartial) notes.push(t("search.indexPartial"));
    if (hint) notes.push(hint);
    for (const text of notes) {
      const note = document.createElement("tr");
      note.innerHTML =
        '<td colspan="5"><div class="match-snippet">' +
        escapeHtml(text) + "</div></td>";
      rowsEl.appendChild(note);
    }
  }

  const searchInput = document.getElementById("search-input");
  searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    const q = searchInput.value.trim();
    if (q.length < 2) {
      searchSeq++; // a pending request must not land on a cleared field
      clearSearch();
      return;
    }
    searchTimer = setTimeout(() => runSearch(q), 300);
  });
  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      searchInput.value = "";
      searchSeq++;
      clearSearch();
      searchInput.blur();
    }
  });

  const searchRegexBtn = document.getElementById("search-regex");
  searchRegexBtn.addEventListener("click", () => {
    searchRegex = !searchRegex;
    searchRegexBtn.classList.toggle("active", searchRegex);
    // The mode changed: run the current query again under the new rule
    // (below the minimum the field simply returns to the folder).
    clearTimeout(searchTimer);
    const q = searchInput.value.trim();
    if (q.length >= 2) {
      searchTimer = setTimeout(() => runSearch(q), 0);
    } else {
      searchSeq++;
      clearSearch();
    }
  });

  async function loadFiles(parent) {
    const url = parent == null ? "/api/files" : `/api/files?parent=${parent}`;
    const [listRes, crumbRes] = await Promise.all([
      api(url).then((r) => r.json()),
      parent == null
        ? Promise.resolve({ breadcrumbs: [{ id: null, name: "Home" }] })
        : api(`/api/files/breadcrumb?id=${parent}`).then((r) => r.json()),
    ]);
    // Names at rest (N2): decrypt what the server can only store as
    // blobs - crumbs first (they render below), then the listing; the
    // flag itself survives decryption and feeds the create flows.
    const hadBlobs = listRes.entries.some((e) => e.name_enc);
    await FXEnc.decryptCrumbs(crumbRes.breadcrumbs);
    await FXEnc.decryptNames(listRes.entries, parent);
    if (hadBlobs) sortByName(listRes.entries);
    const lastCrumb = crumbRes.breadcrumbs[crumbRes.breadcrumbs.length - 1];
    currentNamesEnc = !!(lastCrumb && lastCrumb.names_enc);
    renderBreadcrumb(crumbRes.breadcrumbs);
    // Remember every folder on the way here that holds encrypted rows: the
    // copy guard needs to know about a subtree, not just the listing in
    // front of us, because `copy_recursive` refuses keyed descendants.
    if (listRes.entries.some((e) => e.enc_version > 0)) {
      if (parent != null) folderHasEnc[parent] = true;
      for (const b of crumbRes.breadcrumbs) {
        if (b.id != null) folderHasEnc[b.id] = true;
      }
    }
    // Navigating starts a fresh selection — the old one described another folder.
    selected.clear();
    lastCheckIndex = null;
    renderRows(listRes.entries);
    loadReadme(listRes.entries);
    currentPerms =
      parent == null || folderPerms[parent] == null ? PERM_ALL : folderPerms[parent];
    renderToolbar();
    syncSelectionUi();
    // Every mutation (upload, delete, copy, rename, …) ends with a list
    // reload, so refreshing the quota readout here keeps it always current.
    loadMe().catch(() => {});
  }

  // The trash is a view over the caller's own trashed roots, not a folder:
  // no breadcrumb walk of its own, and openFolder() turns the mode off again.
  async function loadTrash() {
    const listRes = await api("/api/files/trash").then((r) => r.json());
    trashView = true;
    // Names at rest: a trashed row keeps its flag (the row is the row),
    // so each name opens through its own parent chain - and the server's
    // blob order is replaced with the name order it would have shown.
    const hadBlobs = listRes.entries.some((e) => e.name_enc);
    for (const e of listRes.entries) {
      if (e.name_enc) await FXEnc.decryptName(e);
    }
    if (hadBlobs) sortByName(listRes.entries);
    // Navigating starts a fresh selection — the old one described real files.
    selected.clear();
    lastCheckIndex = null;
    renderBreadcrumb([
      { id: null, name: "Home" },
      { id: null, name: "Trash" },
    ]);
    renderRows(listRes.entries);
    // The trash has no README: this also drops a banner from the folder
    // behind it and any fetch still in flight for that folder.
    loadReadme([]);
    // The trash swaps the whole toolbar, so no per-folder mask applies here.
    currentPerms = PERM_ALL;
    renderToolbar();
    syncSelectionUi();
  }

  // Leave the trash and go back to the root folder.
  function openHome() {
    openFolder(null);
  }

  // Show the create toolbar only where the viewer holds CREATE. The trash
  // swaps the file actions for its own (Empty trash).
  function renderToolbar() {
    const trashBtn = document.getElementById("trash-btn");
    const emptyBtn = document.getElementById("empty-trash-btn");
    const fileBtns = [
      "new-file-btn",
      "new-folder-btn",
      "new-group-btn",
      "upload-btn",
      "upload-folder-btn",
    ];
    if (trashView) {
      for (const id of fileBtns) document.getElementById(id).style.display = "none";
      dropzone.style.display = "none";
      trashBtn.classList.add("active");
      emptyBtn.style.display = "";
      return;
    }
    trashBtn.classList.remove("active");
    emptyBtn.style.display = "none";
    const canCreate = (currentPerms & PERM_CREATE) !== 0;
    const show = canCreate ? "" : "none";
    for (const id of fileBtns) document.getElementById(id).style.display = show;
    dropzone.style.display = show;
    // A group's top-level folder bootstraps from the root listing only, and
    // only for someone who belongs to a group (concepts/groups.md section 6);
    // inside a folder every member creates ordinary rows anyway.
    document.getElementById("new-group-btn").style.display =
      canCreate && currentParent == null && myGroups.length > 0 ? "" : "none";
  }

  // Binary units (1024-based), matching the server's quota messages, so the
  // topbar and a 507 error always describe the same numbers.
  function fmtBytes(n) {
    if (n >= 1073741824) return (n / 1073741824).toFixed(1) + " GB";
    if (n >= 1048576) return Math.round(n / 1048576) + " MB";
    if (n >= 1024) return Math.round(n / 1024) + " KB";
    return n + " B";
  }

  async function loadMe() {
    const res = await api("/api/me").then((r) => r.json());
    meId = res.id;
    meName = res.username;
    // The whole /api/me payload stays around: the settings dialog shows the
    // same account facts (name, since, storage) without a second fetch.
    meData = res;
    refreshEmailNudge();
    document.getElementById("user-label").textContent =
      res.display_name || res.username;
    // Only administrators get the "User administration" entry; everyone else
    // keeps the menu down to Settings and Sign out. The server also gates the
    // /api/admin endpoints (403), so this is a convenience, not the security.
    const adminBtn = document.getElementById("user-admin-btn");
    if (adminBtn) adminBtn.style.display = res.is_admin ? "" : "none";
    // The theme is part of the account, so it applies before anything else
    // renders - the rows below are painted with it, not around it.
    applyTheme(res.theme);
    renderStorageLabel();
  }

  // Re-derivable from the cached /api/me payload, so the language switch
  // can repaint it without another round trip.
  function renderStorageLabel() {
    const storage = document.getElementById("storage-label");
    if (storage && meData && meData.used_bytes != null && meData.quota_bytes != null) {
      storage.textContent = t("storage.of", {
        used: fmtBytes(meData.used_bytes),
        quota: fmtBytes(meData.quota_bytes),
      });
      storage.title = t("storage.title");
    }
  }

  async function restoreTrashEntry(id) {
    try {
      await api("/api/files/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      // The entry reappears in its original folder (with a " (restored)"
      // suffix when the name was taken in the meantime).
      await loadTrash();
    } catch (e) {
      alert(e.message);
    }
  }

  async function purgeTrashEntry(id) {
    if (!confirm(t("confirm.purgeOne"))) return;
    try {
      await api("/api/files/trash/purge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      await loadTrash();
    } catch (e) {
      alert(e.message);
    }
  }

  async function bulkRestore() {
    for (const entry of selected.values()) {
      try {
        await api("/api/files/trash/restore", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: entry.id }),
        });
      } catch (e) {
        alert(e.message);
        break;
      }
    }
    await loadTrash();
  }

  async function bulkPurge() {
    if (!confirm(t("confirm.purgeN", { n: selected.size }))) return;
    for (const entry of selected.values()) {
      try {
        await api("/api/files/trash/purge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: entry.id }),
        });
      } catch (e) {
        alert(e.message);
        break;
      }
    }
    await loadTrash();
  }

  async function emptyTrash() {
    if (!confirm(t("confirm.emptyTrash"))) return;
    try {
      await api("/api/files/trash/empty", { method: "POST" });
      await loadTrash();
    } catch (e) {
      alert(e.message);
    }
  }

  // ---------- actions ----------
  async function openFolder(id, perms) {
    // Any folder navigation leaves the trash view behind.
    trashView = false;
    currentParent = id;
    if (id != null) {
      if (perms != null) {
        folderPerms[id] = perms;
      } else if (folderPerms[id] == null) {
        // Breadcrumb navigation: ask the server for our mask on that folder.
        try {
          const r = await api(`/api/files/info?id=${id}`).then((r) => r.json());
          folderPerms[id] = r.entry.permissions;
          if (r.entry.owner_id != null) folderOwner[id] = r.entry.owner_id;
        } catch (_) {
          folderPerms[id] = PERM_ALL;
        }
      }
    }
    loadFiles(id).catch((e) => alert(e.message));
  }

  async function newFolder() {
    const name = prompt(t("prompt.newFolder"));
    if (!name || !name.trim()) return;
    try {
      const real = name.trim();
      // Names at rest (N3): under a flag the AAD needs the row id, which
      // does not exist yet - create under a random temp, rename to the
      // id-bound blob right after. Never a plaintext name to the server.
      const temp = await FXEnc.newRowName(currentParent);
      const res = await api("/api/files/folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parent_id: currentParent, name: temp || real }),
      }).then((r) => r.json());
      if (temp) {
        const wrapped = await FXEnc.wrappedNameFor(currentParent, res.entry.id, real);
        await api("/api/files/rename", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: res.entry.id, name: wrapped }),
        });
      }
      await loadFiles(currentParent);
    } catch (e) {
      alert(e.message);
    }
  }

  // ---------- phase 4 write zone (ENCRYPTION.md 12) ----------
  // A folder flagged as an encryption zone demands the key for new writes
  // below it even when the badge is off. The flag rides the breadcrumb, so
  // one request answers for the folder and everything under it; the
  // virtual root has no row and can never be a zone.
  async function zoneActive(parentId) {
    if (parentId == null) return false;
    const crumbs = await api(`/api/files/breadcrumb?id=${parentId}`).then((r) =>
      r.json()
    );
    return (crumbs.breadcrumbs || []).some((c) => c.enc_zone);
  }

  /**
   * Unlock when - and only when - the write target sits in a zone. An
   * unlocked tab, or any unmarked path, proceeds exactly as before: the
   * badge keeps ruling everywhere else (DECISION 11).
   */
  async function ensureZoneUnlocked(parentId) {
    if (FXEnc.unlocked()) return true;
    if (!(await zoneActive(parentId))) return true;
    if (!(await FXEnc.requestKeys())) {
      alert(t("zone.needUnlock"));
      return false;
    }
    return true;
  }

  async function newFile() {
    let name = prompt(t("prompt.newFile"), "note.md");
    if (name === null) return; // cancelled
    name = name.trim();
    if (!name) return;
    // Only text-ish extensions — anything else needs an upload.
    const dot = name.lastIndexOf(".");
    const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
    const editable =
      PREVIEW_EXT.text.indexOf(ext) >= 0 || ext === "md" || ext === "markdown";
    if (!editable) {
      alert(t("file.textOnly"));
      return;
    }
    // A zone demands the key before the row exists: an Unencrypted tab
    // unlocks here instead of leaving a plaintext row in the zone.
    if (!(await ensureZoneUnlocked(currentParent))) return;
    try {
      // Names at rest (N3): two-phase under a flag - random temp, then
      // the id-bound blob - so the server never sees the plaintext.
      const temp = await FXEnc.newRowName(currentParent);
      const res = await api("/api/files/file", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parent_id: currentParent, name: temp || name }),
      }).then((r) => r.json());
      let entry = res.entry;
      if (temp) {
        const wrapped = await FXEnc.wrappedNameFor(currentParent, entry.id, name);
        await api("/api/files/rename", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: entry.id, name: wrapped }),
        });
        entry.name = name;
      }

      // The badge decides, and the badge is honest about it: an Encrypted
      // tab writes the empty container immediately, so the row is encrypted
      // from its first second instead of waiting for a conversion that
      // would otherwise never come; an Unencrypted tab creates a plaintext
      // row without demanding a passphrase for a write the header already
      // describes. The upload path takes the same decision (ENCRYPTION.md
      // 9, flows 2 and 3).
      const encrypt = FXEnc.unlocked();
      if (encrypt) {
        try {
          entry = await FXEnc.writeText(entry, "");
        } catch (e) {
          await discardCreated(entry.id);
          alert(t("file.encFail", { msg: e.message }));
          return;
        }
      }

      await loadFiles(currentParent);
      openPreview(entry); // text files open straight in the editor
    } catch (e) {
      alert(e.message);
    }
  }

  /**
   * Undo a row that was created but could not be encrypted. An empty
   * plaintext file left behind would contradict "everything new is
   * encrypted", so it goes back out of the tree - best effort, since the
   * caller is already reporting a failure.
   */
  async function discardCreated(id) {
    try {
      await api("/api/files/batch/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [id] }),
      });
      await api("/api/files/trash/purge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: id }),
      });
    } catch (_) {
      /* already gone */
    }
    await loadFiles(currentParent);
  }

  async function renameEntry(id, currentName) {
    const name = prompt(t("prompt.rename"), currentName);
    if (!name || !name.trim() || name.trim() === currentName) return;
    try {
      await api("/api/files/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Names at rest (N2): the row exists, so the wrap binds its id -
        // plaintext under an unflagged parent, blob under a flagged one.
        body: JSON.stringify({
          id,
          name: await FXEnc.wrapRename(currentParent, id, name.trim()),
        }),
      });
      await loadFiles(currentParent);
    } catch (e) {
      alert(e.message);
    }
  }

  async function deleteEntry(id, isDir, name) {
    const promptText = isDir
      ? t("confirm.moveFolder", { name })
      : t("confirm.moveFile", { name });
    if (!confirm(promptText)) return;
    try {
      // Same endpoint as the bulk bar — a single item is a batch of one.
      const res = await api("/api/files/batch/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [id] }),
      });
      reportOutcome(await res.json());
      await loadFiles(currentParent);
    } catch (e) {
      alert(e.message);
    }
  }

  function downloadFile(id, name, entry) {
    // An encrypted row arrives as FXE1 ciphertext behind an octet-stream
    // Content-Type: the server has no plaintext to describe. Turning those
    // bytes back into a file needs this tab's root key, so the unlock prompt
    // may legitimately appear here.
    if (entry && entry.enc_version > 0) {
      FXEnc.requestKeys()
        .then((ok) => (ok ? FXEnc.download(entry) : null))
        .catch((e) => alert(e.message));
      return;
    }
    // Trigger a browser download via a temporary anchor.
    const a = document.createElement("a");
    a.href = `/api/files/download?id=${id}`;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  // ---------- file preview (lightbox) ----------
  const previewModal = document.getElementById("preview-modal");

  // Extensions the browser renders natively, mirroring `extension_type()` in
  // src/web/routes/files.rs. The server stays the authority on the actual
  // Content-Type; this list only decides what a click opens.
  //
  // ---------- office editor overlay (concepts/office.md) ----------
  // One POST mints the session; the response carries everything the overlay
  // needs (target URL, token, expiry, embed flow). Every failure - no
  // engine, no UPDATE, encrypted row, vanished file, dead session - lands on
  // the same line, and the menu/row only offer the entry when the server
  // could accept the mint anyway.
  async function openOffice(entry) {
    // An encrypted row: hand the decrypted source over first - the engine
    // and the server never see a key, the row itself stays ciphertext
    // (concepts/office.md section 16). The mint then finds the source.
    if (entry.enc_version > 0) {
      try {
        if (!FXEnc.unlocked() && !(await FXEnc.requestKeys())) return;
        const blob = await FXEnc.previewBlob(entry);
        const src = new Uint8Array(await blob.arrayBuffer());
        const sent = await fetch("/api/office/enc-source?id=" + entry.id, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          credentials: "same-origin",
          body: src,
        });
        if (!sent.ok) throw new Error(await sent.text());
      } catch (e) {
        alert(t("office.failed"));
        return;
      }
    }
    let res = null;
    try {
      res = await fetch("/api/office/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ id: entry.id }),
      });
    } catch (e) {
      res = null;
    }
    if (!res || !res.ok) {
      alert(t("office.failed"));
      return;
    }
    const cfg = await res.json();
    buildOfficeOverlay(entry.name, cfg, entry);
  }

  // Full-bleed overlay: a thin toolbar over the engine's frame, so the
  // editor owns the viewport like its own tab. Two embed flows, chosen
  // server-side (concepts/office.md section 5): `form` posts the token into
  // the frame (the official WOPI host page - the OnlyOffice/Euro-Office
  // route), `iframe` carries it in the URL (Collabora's route). Closing
  // drops the frame - the engine flushes its document on unload - and
  // refreshes the listing so size and mtime show the save.
  function buildOfficeOverlay(name, cfg, entry) {
    const encEntry = entry && entry.enc_version > 0 ? entry : null;
    const overlay = document.createElement("div");
    overlay.className = "office-overlay";

    const bar = document.createElement("div");
    bar.className = "office-toolbar";
    const title = document.createElement("span");
    title.className = "office-title";
    title.textContent = name;
    const close = document.createElement("button");
    close.type = "button";
    close.className = "btn office-close";
    close.textContent = t("office.close");
    bar.append(title, close);

    const frame = document.createElement("iframe");
    frame.name = "office_frame";
    frame.title = t("office.open");
    frame.className = "office-frame";
    // The official WOPI host page's sandbox list: the engine gets its
    // scripts, downloads and modals, nothing more (concepts/office.md 7).
    frame.setAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals",
    );
    frame.setAttribute("allow", "autoplay camera microphone display-capture");

    let form = null;
    if (cfg.mode === "form") {
      form = document.createElement("form");
      form.id = "office_form";
      form.target = "office_frame";
      form.method = "post";
      form.action = cfg.url;
      form.style.display = "none";
      const tok = document.createElement("input");
      tok.type = "hidden";
      tok.name = "access_token";
      tok.value = cfg.access_token;
      const ttl = document.createElement("input");
      ttl.type = "hidden";
      ttl.name = "access_token_ttl";
      ttl.value = String(cfg.access_token_ttl);
      form.append(tok, ttl);
      document.body.appendChild(form);
    }

    overlay.append(bar, frame);
    document.body.appendChild(overlay);

    const shutdown = async () => {
      if (form) form.remove();
      overlay.remove();
      // An encrypted row: fetch the engine's save, re-encrypt under the
      // row's own key and write it back as a new version - the row never
      // held engine plaintext (section 16). 404 means nothing was saved.
      if (encEntry) {
        try {
          const res = await fetch("/api/office/enc-result?id=" + encEntry.id, {
            credentials: "same-origin",
          });
          if (res.ok) {
            const plain = new Uint8Array(await res.arrayBuffer());
            await FXEnc.encryptOfficeResult(encEntry, plain);
          }
          await fetch("/api/office/enc-close?id=" + encEntry.id, {
            method: "POST",
            credentials: "same-origin",
          });
        } catch (e) {
          alert(t("office.failed"));
        }
      }
      // The save lands on close; reload so the row shows it.
      loadFiles(currentParent).catch((e) => alert(e.message));
    };
    close.addEventListener("click", shutdown);

    if (cfg.mode === "form") {
      form.submit();
    } else {
      // iframe flow: the token travels in the query string of the URL the
      // server minted.
      frame.src = cfg.url;
    }
  }

  // The extension is the first answer and the sniffed MIME type the fallback:
  // a file uploaded without one carries the type the server read from its
  // bytes (POST /api/files/upload sniffs them - `resolve_mime` in
  // src/files/mod.rs), and that is what opens a plain text note in the editor
  // instead of downloading it. Encrypted rows have mime = null and stay
  // decided by name alone - their bytes are ciphertext the server never saw.
  const PREVIEW_EXT = {
    image: ["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "ico", "apng", "svg"],
    video: ["mp4", "webm", "ogv", "mov", "m4v"],
    audio: ["mp3", "wav", "ogg", "oga", "opus", "m4a", "aac", "flac"],
    pdf: ["pdf"],
    html: ["html", "htm"],
    text: [
      "txt", "text", "md", "markdown", "csv", "tsv", "log", "json", "xml",
      "yml", "yaml", "toml", "ini", "cfg", "conf", "env", "sql", "rst",
      "tex", "diff", "patch", "rs", "js", "mjs", "cjs", "jsx", "ts", "tsx",
      "py", "rb", "go", "java", "c", "h", "cc", "cpp", "hpp", "cs", "php",
      "sh", "bash", "zsh", "pl", "lua", "swift", "kt", "kts", "scala", "r",
      "vue", "svelte", "css", "scss", "sass", "less",
    ],
  };

  function previewKind(name, mime) {
    const dot = name.lastIndexOf(".");
    if (dot >= 0) {
      const ext = name.slice(dot + 1).toLowerCase();
      for (const kind of Object.keys(PREVIEW_EXT)) {
        if (PREVIEW_EXT[kind].indexOf(ext) >= 0) return kind;
      }
    }
    // No usable extension: the MIME type the server sniffed from the bytes
    // is the second opinion. text/* opens in the editor (the editor is the
    // safe view of text - it never renders it), everything else maps onto
    // the same kinds the extension table knows.
    if (mime) {
      if (mime.startsWith("text/")) return "text";
      if (mime.startsWith("image/")) return "image";
      if (mime.startsWith("video/")) return "video";
      if (mime.startsWith("audio/")) return "audio";
      if (mime === "application/pdf") return "pdf";
    }
    return null;
  }

  // A decrypted preview lives on an object URL: only this tab can open it,
  // it dies with the tab, and a fresh one replaces it on every preview. One
  // at a time, released on close - the file bytes leave the worker with the
  // URL, so keeping the pair alive after the lightbox shuts would hold the
  // whole plaintext in memory for nothing.
  let previewUrl = null;
  let previewEntry = null;

  function releasePreviewUrl() {
    if (!previewUrl) return;
    URL.revokeObjectURL(previewUrl);
    previewUrl = null;
  }

  // Android's Chromium cannot render PDFs inside an <iframe> (only
  // top-level tabs): the frame stays blank or the navigation is handed
  // to the download manager - which is exactly the "PDF preview is
  // broken on my Android phone" report, while desktop and iOS (WebKit)
  // embed fine. Instead of a frame that cannot work there, the lightbox
  // offers an explicit open button: the tap IS the user gesture
  // window.open needs, and a top-level PDF - blob: or http - renders in
  // Chrome's own viewer on Android.
  function pdfNeedsNewTab() {
    const ua = navigator.userAgent;
    return /Android/.test(ua) && /Chrome\/|EdgA|SamsungBrowser|OPR\//.test(ua);
  }

  function previewElement(kind, src, name) {
    let el;
    if (kind === "image") {
      el = document.createElement("img");
      el.src = src;
      el.alt = name;
    } else if (kind === "video") {
      el = document.createElement("video");
      el.controls = true;
      el.src = src;
      // The codec wall: a track the browser cannot decode (HEVC on most
      // desktops) plays its audio and shows a black frame. The video
      // track's absence is the honest signal - videoWidth stays 0 - so
      // say so instead of presenting a broken player (field report:
      // "the player shows, the picture does not").
      el.addEventListener("loadedmetadata", () => {
        if (el.videoWidth === 0) {
          const note = document.createElement("div");
          note.className = "pdf-open";
          const hint = document.createElement("p");
          hint.className = "empty-small";
          hint.textContent = t("preview.codec");
          note.appendChild(hint);
          if (el.parentNode) el.replaceWith(note);
        }
      });
    } else if (kind === "audio") {
      el = document.createElement("audio");
      el.controls = true;
      el.src = src;
    } else if (kind === "pdf" && pdfNeedsNewTab()) {
      el = document.createElement("div");
      el.className = "pdf-open";
      const hint = document.createElement("p");
      hint.className = "empty-small";
      hint.textContent = t("preview.pdfNoEmbed");
      const open = document.createElement("button");
      open.type = "button";
      open.className = "btn";
      open.textContent = t("preview.newTab");
      open.addEventListener("click", () => window.open(src, "_blank"));
      el.appendChild(hint);
      el.appendChild(open);
      return el; // semantic preview-pdf class does not fit a fallback block
    } else {
      // PDF (the browser's own viewer) and HTML both render in a frame.
      el = document.createElement("iframe");
      el.src = src;
      el.title = name;
    }
    el.className = `preview-${kind}`;
    return el;
  }

  function previewFailed(body, why) {
    body.innerHTML = "";
    const msg = document.createElement("div");
    msg.className = "empty-small";
    msg.textContent = why
      ? t("preview.failedWhy", { why })
      : t("preview.failed");
    body.appendChild(msg);
  }

  // The gallery the arrows walk: every previewable row of the listing on
  // screen, in its display order - an image folder becomes an image
  // gallery, a mixed folder its natural sequence. A preview opened from
  // somewhere that is not the listing (right after creating a row, a
  // dialog) finds no match and shows no arrows.
  let previewGallery = [];
  let previewIndex = -1;

  function buildGallery(entry) {
    previewGallery = currentEntries.filter(
      (f) => !f.is_dir && (permsOf(f) & PERM_READ) && previewKind(f.name, f.mime)
    );
    previewIndex = previewGallery.findIndex((f) => f.id === entry.id);
    updateNav();
  }

  function updateNav() {
    const prev = document.getElementById("preview-prev-btn");
    const next = document.getElementById("preview-next-btn");
    prev.title = t("preview.prev");
    prev.setAttribute("aria-label", prev.title);
    next.title = t("preview.next");
    next.setAttribute("aria-label", next.title);
    // Arrows vanish at the ends of the gallery - and when this preview is
    // not part of one.
    prev.hidden = previewIndex <= 0;
    next.hidden = previewIndex < 0 || previewIndex + 1 >= previewGallery.length;
  }

  // One step through the gallery; the same unsaved-changes gate Close uses,
  // so arrowing away from unsaved text still asks first.
  async function stepPreview(delta) {
    const target = previewGallery[previewIndex + delta];
    if (!target) return;
    if (!(await confirmUnsaved())) return;
    await openPreview(target);
  }

  async function openPreview(entry) {
    const kind = previewKind(entry.name, entry.mime);
    if (!kind || entry.is_dir) return;
    previewEntry = entry;
    // The preview jumps the thumbnail queue: the queue pauses while this
    // is open and resumes when it closes.
    previewActive = true;
    releasePreviewUrl();
    buildGallery(entry);
    document.getElementById("preview-name").textContent = entry.name;
    const src = `/api/files/preview?id=${entry.id}`;
    const encrypted = entry.enc_version > 0;
    const newtab = document.getElementById("preview-newtab");
    // That endpoint refuses ciphertext, so an encrypted row has no tab to
    // open in - a decrypted blob URL only lives in this one - and the link
    // is hidden rather than handed a URL that answers 400.
    newtab.style.display = encrypted ? "none" : "";
    newtab.href = encrypted ? "#" : src;

    const body = document.getElementById("preview-body");
    body.innerHTML = "";
    if (kind === "text") {
      // Text-ish files open in the editor instead of a plain frame.
      body.style.display = "none";
      editorRoot.style.display = "flex";
      openEditor(entry);
      return;
    }
    closeEditor();
    body.style.display = "";

    // Phase 2 (ENCRYPTION.md 12): the tab pulls the container itself, the
    // worker decrypts it and the frame renders the plaintext from an object
    // URL - the same bytes Download would save, held only while the preview
    // is open. Before the bytes arrive the lightbox says so rather than
    // guessing at a half-finished frame.
    if (encrypted) {
      const holder = document.createElement("div");
      holder.className = "empty-small";
      holder.textContent = t("preview.decrypting");
      body.appendChild(holder);
      previewModal.style.display = "flex";
      try {
        if (!(await FXEnc.requestKeys())) {
          throw new Error(t("preview.encHint"));
        }
        const blob = await FXEnc.previewBlob(entry);
        if (previewEntry !== entry) return; // closed or replaced meanwhile
        previewUrl = URL.createObjectURL(blob);
        body.innerHTML = "";
        const el = previewElement(kind, previewUrl, entry.name);
        // The plaintext route is sandboxed by the server's CSP header, which
        // a blob URL never reaches: the frame has to carry the sandbox
        // itself, so previewed HTML cannot script the fxcloud tab.
        if (kind === "html") el.setAttribute("sandbox", "");
        body.appendChild(el);
      } catch (e) {
        if (previewEntry === entry) previewFailed(body, e.message);
      }
      return;
    }

    const el = previewElement(kind, src, entry.name);
    if (kind === "image" || kind === "video" || kind === "audio") {
      el.addEventListener("error", () => {
        if (previewEntry === entry) previewFailed(body, "");
      });
    }
    body.appendChild(el);
    previewModal.style.display = "flex";
  }

  // Close the lightbox. An edited file keeps its changes until the user
  // picks save/discard in the dialog - never behind a reflex click.
  async function closePreview() {
    if (!(await confirmUnsaved())) return;
    previewModal.style.display = "none";
    previewEntry = null;
    releasePreviewUrl();
    const body = document.getElementById("preview-body");
    body.innerHTML = "";
    body.style.display = "";
    closeEditor();
    previewActive = false;
    thumbPump();
  }

  // ---------- text editor (inside the lightbox) ----------
  const editorRoot = document.getElementById("editor-root");
  const editorText = document.getElementById("editor-text");
  const editorStatus = document.getElementById("editor-status");
  const editorMeta = document.getElementById("editor-meta");
  const editorMdToggle = document.getElementById("editor-md-toggle");
  const editorMdPane = document.getElementById("editor-md");
  let editorEntry = null; // file open in the editor
  let editorBaseline = ""; // content as loaded/saved (dirty check)
  let editorIsMd = false;
  let editorMdOn = true; // preview pane on/off, remembered across opens

  function editorDirty() {
    return editorEntry !== null && editorText.value !== editorBaseline;
  }

  function setEditorStatus(text) {
    editorStatus.textContent = text;
    editorStatus.classList.toggle("unsaved", text === t("editor.unsaved"));
  }

  function updateEditorMeta() {
    const lines = editorText.value === "" ? 1 : editorText.value.split("\n").length;
    editorMeta.textContent = t("editor.meta", { lines, chars: editorText.value.length });
  }

  function setEditorMdVisible(on) {
    editorMdPane.style.display = on ? "" : "none";
    editorMdToggle.setAttribute("aria-pressed", String(on));
    editorMdToggle.classList.toggle("active", on);
    if (on) renderMarkdown();
  }

  function openEditor(entry) {
    editorEntry = entry;
    previewModal.style.display = "flex";
    editorIsMd = /\.(md|markdown)$/i.test(entry.name);
    editorText.value = "";
    editorBaseline = "";
    setEditorStatus(t("editor.loading"));
    updateEditorMeta();
    editorMdToggle.style.display = editorIsMd ? "" : "none";
    setEditorMdVisible(editorIsMd && editorMdOn);
    // An encrypted row has no server-side preview to read: that endpoint
    // refuses ciphertext outright. The editor pulls the container from
    // /api/files/content and decrypts it here instead, so an encrypted
    // .md opens exactly like a plaintext one.
    const load =
      entry.enc_version > 0
        ? FXEnc.requestKeys().then((ok) => {
            if (!ok) {
              throw new Error(t("preview.encEditHint"));
            }
            return FXEnc.readText(entry);
          })
        : api(`/api/files/preview?id=${entry.id}`).then((r) => r.text());
    load
      .then((text) => {
        if (editorEntry !== entry) return; // another file opened meanwhile
        editorText.value = text;
        editorBaseline = text;
        setEditorStatus("");
        updateEditorMeta();
        if (editorMdPane.style.display !== "none") renderMarkdown();
        editorText.focus();
      })
      .catch((e) => setEditorStatus(t("editor.loadFailed", { msg: e.message })));
  }

  function closeEditor() {
    editorEntry = null;
    editorBaseline = "";
    editorText.value = "";
    editorRoot.style.display = "none";
    editorMdPane.innerHTML = "";
    setEditorStatus("");
  }

  // Returns a promise: true when the bytes are on the server, false when the
  // save failed (status line keeps the error). The close flow awaits it, so
  // a failed save never closes the lightbox over unsaved text.
  function saveEditor() {
    if (!editorEntry) return Promise.resolve(false);
    const entry = editorEntry;
    const content = editorText.value;
    setEditorStatus(t("editor.saving"));
    const save = (async () => {
      if (entry.enc_version > 0) return FXEnc.writeText(entry, content);
      // The write zone (ENCRYPTION.md phase 4): a plaintext row below a
      // flagged folder is promoted on save - the key is demanded first,
      // and the plaintext history drops with the plaintext itself.
      if (await zoneActive(entry.parent_id)) {
        if (!FXEnc.unlocked() && !(await FXEnc.requestKeys())) {
          throw new Error(t("zone.needUnlock"));
        }
        if (FXEnc.unlocked()) return FXEnc.writeText(entry, content, true);
      }
      return api(`/api/files/content?id=${entry.id}`, {
        method: "PUT",
        headers: { "Content-Type": "text/plain; charset=utf-8" },
        body: content,
      }).then((r) => r.json());
    })();
    return save
      .then((res) => {
        // The row changed on the server, whatever the editor does next - so
        // this runs before the "still this file?" check below. An encrypted
        // save re-wraps the row under a fresh file key (5.4), and the object
        // in hand is not necessarily one of the rendered rows (newFile() hands
        // the editor the *save response*), which means the folder behind the
        // lightbox is the only other place holding a key for this row. Skip
        // this refresh - it used to sit behind the check, so closing the
        // lightbox during the round trip skipped it too - and every row keeps
        // the previous key. That key still unwraps, so the next open fails
        // later and much more confusingly: "decryption failed for chunk 0".
        if (res.entry) {
          entry.size = res.entry.size;
          entry.modified_at = res.entry.modified_at;
          if (res.entry.enc_key) entry.enc_key = res.entry.enc_key;
          openFolder(currentParent);
        }
        if (editorEntry !== entry) return true; // another file opened meanwhile
        editorBaseline = content;
        setEditorStatus(t("editor.saved"));
        window.setTimeout(() => {
          if (editorStatus.textContent === t("editor.saved")) setEditorStatus("");
        }, 2000);
        updateEditorMeta();
        return true;
      })
      .catch((e) => {
        setEditorStatus(t("editor.saveFailed", { msg: e.message }));
        return false;
      });
  }

  // ---------- unsaved-changes dialog (save / discard / cancel) ----------
  const discardModal = document.getElementById("discard-modal");
  const discardBody = document.getElementById("discard-body");
  const discardSaveBtn = document.getElementById("discard-save-btn");
  const discardDiscardBtn = document.getElementById("discard-discard-btn");
  const discardCancelBtn = document.getElementById("discard-cancel-btn");
  let discardChoice = null; // resolve of the question currently on screen

  function endDiscard(choice) {
    discardModal.style.display = "none";
    const resolve = discardChoice;
    discardChoice = null;
    if (resolve) resolve(choice);
  }

  // Three answers instead of the old confirm(): Save carries the focus, so
  // Enter saves - a reflex click that used to throw the edit away now keeps
  // it. Discard throws it away, Cancel stays where the user is.
  function askDiscard(name) {
    discardBody.textContent = t("editor.unsaved.body", { name });
    discardModal.style.display = "flex";
    discardSaveBtn.focus();
    return new Promise((resolve) => {
      discardChoice = resolve;
    });
  }

  discardSaveBtn.addEventListener("click", () => endDiscard("save"));
  discardDiscardBtn.addEventListener("click", () => endDiscard("discard"));
  discardCancelBtn.addEventListener("click", () => endDiscard("cancel"));
  discardModal.addEventListener("click", (e) => {
    if (e.target === discardModal) endDiscard("cancel");
  });
  // Escape answers the question - on document, so it works whatever the
  // focus sits on (the dialog has no focus trap). The lightbox handler sees
  // the same event first, finds the dialog up in confirmUnsaved() and stays
  // put; there is nothing left for it to close.
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && discardChoice) endDiscard("cancel");
  });

  // True when the editor may be left: nothing pending, the user discarded,
  // or the save they asked for landed. A failed save keeps the lightbox open
  // with the error in the status line - that text is the last copy and does
  // not get closed over.
  async function confirmUnsaved() {
    if (!(editorEntry && editorDirty())) return true;
    if (discardChoice) return false; // dialog already up (re-entrant close)
    const choice = await askDiscard(editorEntry.name);
    if (choice === "save") return saveEditor();
    return choice !== "cancel";
  }

  // Mini Markdown renderer for the preview pane. Everything is HTML-escaped
  // before the transformations run and link/image targets are restricted to
  // http(s) and relative URLs, so a note can never run script in this origin.
  function mdToHtml(src) {
    const esc = (s) =>
      s.replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    const safeUrl = (u) => (/^(https?:\/\/|\/|#)/i.test(u.trim()) ? u.trim() : "#");
    const inline = (s) => {
      let out = esc(s);
      // Code spans first: their content must survive every other rule.
      const codes = [];
      out = out.replace(/`([^`]+)`/g, (_, c) => {
        codes.push(c);
        return `\uE000${codes.length - 1}\uE000`;
      });
      out = out
        .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) => {
          const src2 = safeUrl(url);
          if (src2 === "#") return alt;
          return `<img src="${src2}" alt="${alt}">`;
        })
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, url) =>
          `<a href="${safeUrl(url)}" target="_blank" rel="noopener noreferrer">${text}</a>`,
        )
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/\*([^*]+)\*/g, "<em>$1</em>")
        .replace(/~~([^~]+)~~/g, "<del>$1</del>");
      return out.replace(/\uE000(\d+)\uE000/g, (_, i) => `<code>${codes[+i]}</code>`);
    };
    const lines = src.replace(/\r\n?/g, "\n").split("\n");
    let html = "";
    let para = [];
    let listType = null; // "ul" | "ol" while a list is open
    let quote = [];
    let fence = null; // accumulated content of an open ``` block
    const closePara = () => {
      if (para.length) {
        html += `<p>${para.join("<br>")}</p>`;
        para = [];
      }
    };
    const closeList = () => {
      if (listType) {
        html += `</${listType}>`;
        listType = null;
      }
    };
    const closeQuote = () => {
      if (quote.length) {
        html += `<blockquote>${quote.join("<br>")}</blockquote>`;
        quote = [];
      }
    };
    for (const raw of lines) {
      if (fence !== null) {
        if (/^\s*```/.test(raw)) {
          html += `<pre><code>${esc(fence.join("\n"))}</code></pre>`;
          fence = null;
        } else {
          fence.push(raw);
        }
        continue;
      }
      if (/^\s*```/.test(raw)) {
        closePara();
        closeList();
        closeQuote();
        fence = [];
        continue;
      }
      if (/^\s*$/.test(raw)) {
        closePara();
        closeList();
        closeQuote();
        continue;
      }
      const heading = raw.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        closePara();
        closeList();
        closeQuote();
        const level = heading[1].length;
        html += `<h${level}>${inline(heading[2])}</h${level}>`;
        continue;
      }
      if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(raw)) {
        closePara();
        closeList();
        closeQuote();
        html += "<hr>";
        continue;
      }
      const quoted = raw.match(/^>\s?(.*)$/);
      if (quoted) {
        closePara();
        closeList();
        quote.push(inline(quoted[1]));
        continue;
      }
      const ulItem = raw.match(/^\s*[-*+]\s+(.*)$/);
      const olItem = raw.match(/^\s*\d+\.\s+(.*)$/);
      if (ulItem || olItem) {
        closePara();
        closeQuote();
        const want = ulItem ? "ul" : "ol";
        if (listType !== want) {
          closeList();
          html += `<${want}>`;
          listType = want;
        }
        html += `<li>${inline((ulItem || olItem)[1])}</li>`;
        continue;
      }
      closeList();
      closeQuote();
      para.push(inline(raw));
    }
    if (fence !== null) html += `<pre><code>${esc(fence.join("\n"))}</code></pre>`;
    closePara();
    closeList();
    closeQuote();
    return html;
  }

  function renderMarkdown() {
    editorMdPane.innerHTML = mdToHtml(editorText.value);
  }

  let mdRenderTimer = null;
  editorText.addEventListener("input", () => {
    if (editorEntry === null) return;
    setEditorStatus(editorDirty() ? "* unsaved" : "");
    updateEditorMeta();
    if (editorIsMd && editorMdPane.style.display !== "none") {
      window.clearTimeout(mdRenderTimer);
      mdRenderTimer = window.setTimeout(renderMarkdown, 150);
    }
  });
  editorText.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const start = editorText.selectionStart;
      const end = editorText.selectionEnd;
      if (e.shiftKey) {
        // Unindent the current line by up to two spaces.
        const value = editorText.value;
        const lineStart = value.lastIndexOf("\n", start - 1) + 1;
        const drop = value.slice(lineStart, lineStart + 2) === "  " ? 2 : 0;
        if (drop) {
          editorText.value = value.slice(0, lineStart) + value.slice(lineStart + drop);
          editorText.selectionStart = Math.max(lineStart, start - drop);
          editorText.selectionEnd = end - drop;
          editorText.dispatchEvent(new Event("input"));
        }
      } else {
        editorText.setRangeText("  ", start, end, "end");
        editorText.dispatchEvent(new Event("input"));
      }
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      saveEditor();
    }
  });
  document.getElementById("editor-save-btn").addEventListener("click", saveEditor);
  editorMdToggle.addEventListener("click", () => {
    editorMdOn = !editorMdOn;
    setEditorMdVisible(editorIsMd && editorMdOn);
  });

  // ---------- upload (files, folders, drag & drop) ----------
  const statusEl = document.getElementById("upload-status");

  function setUploadStatus(text) {
    if (text == null) {
      statusEl.style.display = "none";
      statusEl.textContent = "";
    } else {
      statusEl.style.display = "";
      statusEl.textContent = text;
    }
  }

  // Flatten a dropped FileSystemEntry tree into items:
  //   {file, path} for files (path = "Top/Sub/name.txt"), and
  //   {dir,  path} for folders — so empty folders get created too.
  function flattenEntry(entry, prefix) {
    return new Promise((resolve) => {
      if (entry.isFile) {
        entry.file(
          (file) => resolve([{ file, path: prefix + entry.name }]),
          () => resolve([])
        );
        return;
      }
      if (!entry.isDirectory) {
        resolve([]);
        return;
      }
      const path = prefix + entry.name;
      const reader = entry.createReader();
      // readEntries yields at most ~100 entries per call — loop until empty.
      const readAll = () =>
        new Promise((res) => reader.readEntries((batch) => res(batch), () => res([])));
      (async () => {
        const out = [{ dir: path }];
        let batch;
        do {
          batch = await readAll();
          for (const child of batch) {
            out.push(...(await flattenEntry(child, path + "/")));
          }
        } while (batch.length > 0);
        resolve(out);
      })();
    });
  }

  // Walk `dirPath` from the upload root, ensuring each level exists.
  // Returns the folder id, `null` for the root itself, or `undefined` on
  // failure (the message is pushed into `failures`; the subtree is skipped).
  async function ensurePath(base, dirPath, cache, failures, failedDirs) {
    const parts = dirPath.split("/").filter(Boolean);
    let parentId = base;
    let acc = "";
    for (const seg of parts) {
      acc = acc ? acc + "/" + seg : seg;
      if (failedDirs.has(acc)) return undefined;
      if (cache.has(acc)) {
        parentId = cache.get(acc);
        continue;
      }
      try {
        const body = await FXEnc.ensureFolder(parentId, seg);
        parentId = body.entry.id;
        cache.set(acc, parentId);
      } catch (e) {
        failedDirs.add(acc);
        failures.push(t("upload.itemFail", { path: acc + "/", msg: e.message }));
        return undefined;
      }
    }
    return parentId;
  }

  // Upload a prepared item list ({file,path} / {dir,path}), creating missing
  // folders on the way. One failing item never aborts the rest.
  async function uploadTree(items) {
    const files = items.filter((i) => i.file);
    if (items.length === 0) return;
    const base = currentParent; // null = own root

    // One decision for the whole drop, taken before anything is created.
    //
    // It follows the badge, not a prompt: an Encrypted tab encrypts, an
    // Unencrypted tab (keys exist, they are simply not loaded here) uploads
    // as-is and says so in the header. So plaintext is never written behind
    // an Encrypted badge, and no passphrase is ever demanded for a write the
    // badge already describes. Before setup the feature is off, and the
    // badge is what invites turning it on. Opening an encrypted row still
    // asks - those bytes cannot be read any other way.
    //
    // The destination is deliberately not part of this test. `create_file`
    // always mints the new row under the uploader's id, so the file key is
    // always wrapped with *our* root key and stored on a row we own - which
    // makes it correct inside our own tree, inside a folder someone shared
    // with us, or anywhere else an upload is allowed to land.
    //
    // The zone is the one exception to "not a prompt": a folder flagged as
    // an encryption zone unlocks here first - and then everything in this
    // drop encrypts, because the tab is unlocked (ENCRYPTION.md phase 4).
    if (!(await ensureZoneUnlocked(base))) return;
    const encrypt = FXEnc.unlocked();

    const failures = [];
    const failedDirs = new Set();
    const cache = new Map([["", base]]);
    let done = 0;

    try {
      // Folders first so empty ones exist before files land.
      for (const item of items) {
        if (!item.dir) continue;
        await ensurePath(base, item.dir, cache, failures, failedDirs);
      }
      for (const item of files) {
        const parts = item.path.split("/").filter(Boolean);
        const fileName = parts.pop();
        const parentId = await ensurePath(base, parts.join("/"), cache, failures, failedDirs);
        if (parentId === undefined) continue; // reason already recorded
        setUploadStatus(
          t("upload.at", { i: done + 1, n: files.length, path: item.path }) +
            (encrypt ? t("upload.encrypted") : "")
        );
        try {
          if (encrypt) {
            // Two-phase: reserve the row, encrypt against its id, fill it.
            await FXEnc.encryptUpload(item.file, parentId, fileName);
          } else {
            // Names at rest (N3): under a flag the multipart filename
            // goes in as a random temp and is renamed to the id-bound
            // blob the moment the row exists.
            const temp = await FXEnc.newRowName(parentId);
            const fd = new FormData();
            fd.append("parent", parentId == null ? "" : String(parentId));
            fd.append("file", item.file, temp || fileName);
            const res = await api("/api/files/upload", { method: "POST", body: fd });
            if (temp) {
              const created = await res.json();
              const wrapped = await FXEnc.wrappedNameFor(
                parentId,
                created.entry.id,
                fileName
              );
              await api("/api/files/rename", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: created.entry.id, name: wrapped }),
              });
            }
          }
        } catch (e) {
          failures.push(t("upload.itemFail", { path: item.path, msg: e.message }));
        }
        done += 1;
      }
    } finally {
      setUploadStatus(null);
    }

    if (failures.length) {
      alert(
        t("upload.failed", { n: failures.length, m: files.length }) + "\n\n" +
          failures.slice(0, 8).join("\n") +
          (failures.length > 8 ? "\n…" : "")
      );
    }
    await loadFiles(currentParent);
  }

  // Plain file list (file input or simple drop): webkitRelativePath covers
  // the folder-input case ("Top/Sub/name.txt"), plain files use file.name.
  async function uploadFiles(fileList) {
    const items = Array.from(fileList).map((f) => ({
      file: f,
      path: f.webkitRelativePath || f.name,
    }));
    await uploadTree(items);
  }

  // Drag & drop of files *and folders* into the dropzone.
  async function uploadDropped(dt) {
    // Snapshot entry handles synchronously — DataTransferItem accessors may
    // be invalidated once we go async.
    const entries = Array.from(dt.items || [])
      .map((it) => (typeof it.webkitGetAsEntry === "function" ? it.webkitGetAsEntry() : null))
      .filter(Boolean);
    if (entries.length > 0) {
      const flat = [];
      for (const entry of entries) {
        flat.push(...(await flattenEntry(entry, "")));
      }
      await uploadTree(flat);
    } else if (dt.files && dt.files.length) {
      // Browser without the entry API: plain files only.
      await uploadFiles(dt.files);
    }
  }

  // ---------- move / copy ----------
  const transferModal = document.getElementById("transfer-modal");
  let transfer = null; // { mode: "move"|"copy", entries: [...] }
  // Navigation stack inside the picker; starts at the user's root.
  let pickStack = [{ id: null, name: "Home" }];

  // Open the destination picker for one entry (row menu) or the whole
  // selection (bulk bar) — both go through the batch endpoints.
  function openTransferDialog(mode, entries) {
    // A copy mints a brand-new row id, and a key record is bound to its row
    // by `child_id || version` (5.4) - so a copied *file's* record could
    // never be opened against the copy. The server refuses these too; saying
    // so here just means the reason arrives before a round trip that had no
    // chance of working. A keyed *folder* copies fine: the copy arrives
    // unkeyed and gains its own record on the first encrypted write below
    // it, exactly like the original did.
    if (mode === "copy") {
      const keyed = entries.filter((e) => (e.is_dir ? folderHasEnc[e.id] : e.enc_key));
      if (keyed.length > 0) {
        const one =
          keyed.length === 1
            ? "\u201c" + keyed[0].name + "\u201d"
            : t("act.itemsP", { n: keyed.length });
        alert(t("transfer.copyBlocked", { what: one }));
        return;
      }
    }
    transfer = { mode, entries };
    const what =
      entries.length === 1 ? `"${entries[0].name}"` : t("act.items", { n: entries.length });
    document.getElementById("transfer-title").textContent = t(
      mode === "move" ? "transfer.moveTitle" : "transfer.copyTitle",
      { what }
    );
    document.getElementById("transfer-confirm").textContent =
      t(mode === "move" ? "transfer.moveHere" : "transfer.copyHere");
    pickStack = [{ id: null, name: "Home" }];
    transferModal.style.display = "flex";
    renderPick().catch((e) => alert(e.message));
  }

  function closeTransferDialog() {
    transferModal.style.display = "none";
    transfer = null;
  }

  function pickAt(idx) {
    pickStack = pickStack.slice(0, idx + 1);
    renderPick().catch((e) => alert(e.message));
  }

  async function renderPick() {
    const parent = pickStack[pickStack.length - 1].id;
    const url = parent == null ? "/api/files" : `/api/files?parent=${parent}`;
    const res = await api(url).then((r) => r.json());

    // Path strip: clickable crumbs up to the current folder.
    const crumbEl = document.getElementById("pick-crumb");
    crumbEl.innerHTML = "";
    pickStack.forEach((c, i) => {
      if (i > 0) {
        const sep = document.createElement("span");
        sep.className = "sep";
        sep.textContent = "›";
        crumbEl.appendChild(sep);
      }
      if (i === pickStack.length - 1) {
        const cur = document.createElement("span");
        cur.className = "current";
        cur.textContent = crumbLabel(c);
        crumbEl.appendChild(cur);
      } else {
        const a = document.createElement("a");
        a.textContent = crumbLabel(c);
        a.addEventListener("click", () => pickAt(i));
        crumbEl.appendChild(a);
      }
    });

    // Folder list (files are not valid destinations).
    const listEl = document.getElementById("pick-list");
    listEl.innerHTML = "";
    const dirs = res.entries.filter((e) => e.is_dir);
    if (dirs.length === 0) {
      listEl.innerHTML = '<div class="empty-small">' + t("transfer.noSub") + "</div>";
      return;
    }
    for (const d of dirs) {
      const row = document.createElement("div");
      row.className = "pick-row";
      row.innerHTML =
        '<span class="icon folder">📁</span><span class="pick-name">' +
        escapeHtml(d.name) + "</span>" +
        (d.owner_name
          ? ' <span class="shared-badge">↔ ' + escapeHtml(d.owner_name) + "</span>"
          : "");
      row.addEventListener("click", () => {
        pickStack.push({ id: d.id, name: d.name });
        renderPick().catch((e) => alert(e.message));
      });
      listEl.appendChild(row);
    }
  }

  async function transferConfirm() {
    if (!transfer) return;
    const dest = pickStack[pickStack.length - 1];
    const endpoint =
      transfer.mode === "move" ? "/api/files/batch/move" : "/api/files/batch/copy";
    // Moving an encrypted row re-binds its key record to the destination
    // folder's key (5.4: the wrapper is the parent's), so it is a keyed
    // operation in the same sense opening one is. Without keys the row would
    // arrive and never open again, so the move waits for the unlock prompt.
    const keyed = transfer.mode === "move" ? transfer.entries.filter((e) => e.enc_key) : [];
    if (keyed.length > 0 && !(await FXEnc.requestKeys())) {
      alert(t("transfer.noKeyMove"));
      return;
    }
    // Re-binding a moved row's record is the owner's move alone (the server
    // refuses a grantee's replacement of a record that exists, and for good
    // reason: the wrapper is opaque, so a grantee's replacement is
    // indistinguishable from the sabotage it usually is). The re-bind below
    // runs before the move, so a grantee's attempt would just fail there -
    // better to say so here than to half-run a transfer that cannot land.
    if (keyed.some((e) => e.owner_id !== meId)) {
      alert(t("transfer.ownerMoveOnly"));
      return;
    }
    const oldParent = currentParent;
    try {
      // Re-bind first, move second: the record has to name the destination
      // before the row arrives there. The raw key is in hand the whole time,
      // which is what makes undoing a *rejected* move - a name collision,
      // say - one local wrap instead of a rescue operation on a row that
      // nobody can open.
      for (const entry of keyed) {
        await FXEnc.rewrapForParent(entry, oldParent, dest.id);
      }
      const res = await api(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: transfer.entries.map((e) => e.id),
          dest_parent: dest.id,
        }),
      });
      const out = await res.json();
      // Anything the server did not move goes back to naming its old parent
      // (partial batches report the rest in `failed`).
      const movedIds = new Set(out.ok || []);
      for (const entry of keyed) {
        if (movedIds.has(entry.id)) continue;
        try {
          await FXEnc.rewrapForParent(entry, dest.id, oldParent);
        } catch (e) {
          alert(t("transfer.rollback", { name: entry.name, msg: e.message }));
        }
      }
      closeTransferDialog();
      // Names at rest (N6): the move carried bytes, not context - a blob
      // under the old parent's key has to be re-wrapped under the new
      // one, and a name crossing the flag line changes shape. The rows
      // themselves were loaded decrypted, so `entry.name` is plaintext
      // throughout; only the destination's flag decides what it becomes.
      const destFlagged =
        dest.id == null ? false : await FXEnc.folderNamesEnc(dest.id);
      for (const entry of transfer.entries) {
        if (!movedIds.has(entry.id)) continue;
        const wasBlob = !!entry.name_enc;
        if (!wasBlob && !destFlagged) continue; // plain -> plain: no-op
        const want = destFlagged
          ? await FXEnc.wrappedNameFor(dest.id, entry.id, entry.name)
          : entry.name;
        try {
          await api("/api/files/rename", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: entry.id, name: want }),
          });
        } catch (e) {
          alert(e.message);
        }
      }
      // 409 (name exists), 403 (missing permission), 400 (into itself, …)
      reportOutcome(out);
      await loadFiles(currentParent);
    } catch (e) {
      alert(e.message);
    }
  }

  // ---------- bulk actions (operating on the selection) ----------
  function bulkTransfer(mode) {
    const entries = eligible((e) =>
      mode === "move" ? permsOf(e) & PERM_UPDATE : permsOf(e) & PERM_READ
    );
    if (entries.length === 0) {
      alert(t(mode === "move" ? "transfer.noneMove" : "transfer.noneCopy"));
      return;
    }
    openTransferDialog(mode, entries);
  }

  function bulkDelete() {
    const entries = eligible((e) => permsOf(e) & PERM_DELETE);
    if (entries.length === 0) return;

    const files = entries.filter((e) => !e.is_dir);
    const dirs = entries.filter((e) => e.is_dir);
    let msg = t("confirm.bulkDelete", { n: entries.length, m: selected.size });
    if (files.length) {
      msg += "\n\n" + t("batch.files", {
        k: files.length,
        size: formatSize(files.reduce((sum, e) => sum + (e.size || 0), 0)),
      });
    }
    if (dirs.length) {
      msg += "\n" + t("batch.folders", { k: dirs.length });
    }
    msg += skippedNote(entries.length);
    if (!confirm(msg)) return;

    (async () => {
      try {
        const res = await api("/api/files/batch/delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: entries.map((e) => e.id) }),
        });
        reportOutcome(await res.json());
        await loadFiles(currentParent);
      } catch (e) {
        alert(e.message);
      }
    })();
  }

  // Pack the readable part of the selection into one ZIP on the server and
  // hand the download over to the browser.
  function bulkDownload() {
    const entries = eligible((e) => permsOf(e) & PERM_READ);
    if (entries.length === 0) return;

    const encrypted = entries.filter((e) => !e.is_dir && e.enc_version > 0);

    (async () => {
      // The server-side ZIP is a plaintext archive: producing one would mean
      // decrypting these rows server-side, which it cannot do (prepare_zip
      // refuses them with 400). So an encrypted selection falls back to
      // decrypting each row in this tab instead - including the plaintext
      // siblings in the same selection, which still download normally.
      if (encrypted.length > 0) {
        try {
          const ok = await FXEnc.requestKeys();
          if (!ok) return;
          for (const e of encrypted) await FXEnc.download(e);
          for (const e of entries) {
            if (!e.is_dir && e.enc_version === 0) downloadFile(e.id, e.name, e);
          }
        } catch (e) {
          alert(e.message);
        }
        return;
      }

      try {
        const res = await api("/api/files/zip", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: entries.map((e) => e.id) }),
        });
        const body = await res.json();
        // Top-level navigation: the response is an attachment, not a page.
        window.location.href = `/api/files/zip?token=${encodeURIComponent(body.token)}`;
      } catch (e) {
        alert(e.message);
      }
    })();
  }

  function bulkShare() {
    const entries = eligible((e) => e.owner_id === meId);
    if (entries.length === 0) return;
    openShareDialog(entries);
  }

  // ---------- sharing ----------
  const shareModal = document.getElementById("share-modal");
  let shareEntries = []; // one entry (row menu) or the whole selection (bulk bar)

  function openShareDialog(entries) {
    shareEntries = entries;
    document.getElementById("share-title").textContent =
      entries.length === 1
        ? t("share.title1", { name: entries[0].name })
        : t("share.titleN", { n: entries.length });
    document
      .querySelectorAll("#perm-checks input")
      .forEach((cb) => (cb.checked = true));
    shareModal.style.display = "flex";

    // The grantee is picked from a dropdown of accounts — refetch every time
    // the dialog opens so freshly registered users show up immediately.
    loadShareTargets().catch(() => {
      const sel = document.getElementById("share-username");
      sel.innerHTML = "<option disabled>" + t("share.cannotLoad") + "</option>";
      sel.disabled = true;
    });
    // The fingerprint appears with the dialog, not with the confirm: it is
    // there to be compared while choosing, not after deciding.
    showShareFingerprint();

    if (entries.length === 1) {
      // Existing shares only make sense item by item.
      loadShareList().catch((e) => alert(e.message));
      // Public links too: one entry, one set of links.
      openPublicSection(entries[0]);
    } else {
      document.getElementById("share-list").innerHTML =
        '<div class="empty-small">' + t("share.everySelected") + "</div>";
      // No public section for a bulk selection: a link mints against one
      // entry, so the control is hidden rather than silently taking the
      // first selected item.
      document.getElementById("public-section").classList.add("visitor-hidden");
    }
  }

  function closeShareDialog() {
    shareModal.style.display = "none";
    shareEntries = [];
  }

  async function loadShareList() {
    const res = await api(`/api/shares/outgoing?file_id=${shareEntries[0].id}`).then(
      (r) => r.json()
    );
    const listEl = document.getElementById("share-list");
    listEl.innerHTML = "";
    if (res.shares.length === 0) {
      listEl.innerHTML = '<div class="empty-small">' + t("share.none") + "</div>";
      return;
    }
    for (const s of res.shares) {
      const row = document.createElement("div");
      row.className = "share-row";
      const info = document.createElement("div");
      info.className = "share-info";
      info.innerHTML =
        '<span class="share-user">' + escapeHtml(s.username) + "</span>" +
        '<span class="share-perms">' +
        escapeHtml(s.permission_names.map((p) => t("perm." + p)).join(", ")) +
        "</span>";
      row.appendChild(info);
      const rm = document.createElement("button");
      rm.className = "danger";
      rm.textContent = t("act.remove");
      rm.addEventListener("click", async () => {
        try {
          await api(`/api/shares/${s.id}`, { method: "DELETE" });
          await loadShareList();
          //5.6/DECISION4: the row is gone and API access stops, but the
          // folder key itself is still out there - offer the re-key
          // explicitly, never run it silently. A flagged source shows its
          // name as a blob: open it first, the prompt speaks words.
          let shown = s.source_name;
          if (s.name_enc) {
            shown = (
              await FXEnc.decryptName({ id: s.file_id, name: shown, name_enc: s.name_enc })
            ).name;
          }
          if (
            s.is_dir &&
            window.confirm(t("enc.rekey.afterRevoke", { name: shown }))
          ) {
            openRekey(s.file_id, t("enc.migrate.folder", { name: shown }));
          }
        } catch (e) {
          alert(e.message);
        }
      });
      row.appendChild(rm);
      listEl.appendChild(row);
    }
  }

  // ---------- public links (concepts/public_links.md) ----------
  let publicEntry = null; // the single entry whose links are shown

  /**
   * Show the public-link section for one entry: enable it for a plaintext
   * source, or explain why an encrypted one cannot back a link yet (v1 is
   * plaintext-only - the server refuses on top of this, but the control is
   * disabled so the refusal is never a surprise).
   */
  function openPublicSection(entry) {
    publicEntry = entry;
    document.getElementById("public-section").classList.remove("visitor-hidden");
    const encrypted = entry.enc_version > 0;
    document.getElementById("public-encrypted").classList.toggle("visitor-hidden", !encrypted);
    document.getElementById("public-form").classList.toggle("visitor-hidden", encrypted);
    // The one-time box and the list are rebuilt on every open.
    document.getElementById("public-created").classList.add("visitor-hidden");
    document.getElementById("public-once").classList.add("visitor-hidden");
    document.getElementById("public-link-list").innerHTML = "";
    if (!encrypted) loadPublicLinks().catch((e) => alert(e.message));
  }

  async function loadPublicLinks() {
    if (!publicEntry) return;
    const res = await api(`/api/links?file_id=${publicEntry.id}`).then((r) => r.json());
    const listEl = document.getElementById("public-link-list");
    listEl.innerHTML = "";
    if (res.links.length === 0) {
      listEl.innerHTML = '<div class="empty-small">' + t("share.public.none") + "</div>";
      return;
    }
    for (const l of res.links) {
      const row = document.createElement("div");
      row.className = "share-row";
      const info = document.createElement("div");
      info.className = "share-info";
      const label = l.label ? escapeHtml(l.label) + " · " : "";
      const perms = escapeHtml(l.permission_names.map((p) => t("perm." + p)).join(", "));
      let when = "";
      if (l.expiry_mode === "never") {
        when = t("share.public.never");
      } else if (l.expires_at) {
        when = t("share.public.expires", { when: formatDateSafe(l.expires_at) });
      }
      const used = l.last_access_at
        ? t("share.public.used", { when: formatDateSafe(l.last_access_at) })
        : t("share.public.usedNever");
      const dl = t("share.public.downloads", { n: l.download_count });
      info.innerHTML =
        '<span class="share-user">' +
        (l.has_password
          ? '<span class="enc-mark" title="' +
            escapeHtml(t("share.public.locked")) +
            '">' + ICON_SVG.lock + "</span> "
          : "") +
        label + perms + "</span>" +
        '<span class="share-perms">' + escapeHtml([when, used, dl].filter(Boolean).join(" · ")) + "</span>";
      row.appendChild(info);
      const rm = document.createElement("button");
      rm.className = "danger";
      rm.textContent = t("share.public.revoke");
      rm.addEventListener("click", async () => {
        try {
          await api(`/api/links/${l.id}`, { method: "DELETE" });
          await loadPublicLinks();
        } catch (e) {
          alert(e.message);
        }
      });
      row.appendChild(rm);
      listEl.appendChild(row);
    }
  }

  /** Date formatting that does not depend on app.js's dateLocale closure. */
  function formatDateSafe(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    const loc = globalThis.I18N ? globalThis.I18N.dateLocale() : undefined;
    return d.toLocaleString(loc, {
      year: "numeric", month: "short", day: "numeric",
      hour: "2-digit", minute: "2-digit",
    });
  }

  /**
   * Mint a public link. The preset select carries the mask (1/4/15) and the
   * expiry select carries `mode:days` - the server validates both, so a
   * tampered value is a 400, never a link with permissions it did not allow.
   * The response's raw token is shown exactly once, here.
   */
  async function createPublicLink() {
    if (!publicEntry) return;
    const perms = Number(document.getElementById("public-preset").value);
    const expiry = document.getElementById("public-expiry").value;
    const label = document.getElementById("public-label").value.trim();
    const password = document.getElementById("public-password").value;
    let expiry_mode = null;
    let expires_in_days = null;
    if (expiry !== "never") {
      const [mode, days] = expiry.split(":");
      expiry_mode = mode;
      expires_in_days = Number(days);
    } else {
      expiry_mode = "never";
    }
    try {
      const res = await api("/api/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          file_id: publicEntry.id,
          permissions: perms,
          expiry_mode,
          expires_in_days,
          label: label || undefined,
          // Empty means an open link (the server treats it as absent).
          password: password || undefined,
        }),
      });
      const out = await res.json();
      // The clear text lived only in this field: it goes with the
      // one-time URL display.
      document.getElementById("public-password").value = "";
      // One-time display: fill the box, reveal it, and never again.
      const url = location.origin + out.url;
      const box = document.getElementById("public-created");
      document.getElementById("public-url").value = url;
      box.classList.remove("visitor-hidden");
      document.getElementById("public-once").classList.remove("visitor-hidden");
      await loadPublicLinks();
    } catch (e) {
      alert(e.message);
    }
  }

  async function copyPublicUrl() {
    const input = document.getElementById("public-url");
    try {
      await navigator.clipboard.writeText(input.value);
    } catch (_) {
      input.select();
      document.execCommand && document.execCommand("copy");
    }
    const btn = document.getElementById("public-copy-btn");
    const original = btn.textContent;
    btn.textContent = t("share.public.copied");
    setTimeout(() => { btn.textContent = original; }, 1400);
  }

  // Fill the grantee dropdown from the account list: sharing must not depend
  // on knowing the other user's name by heart. Only other accounts appear,
  // and ones that cannot sign in yet are marked as such.
  async function loadShareTargets() {
    const sel = document.getElementById("share-username");
    const users = await api("/api/users").then((r) => r.json());
    sel.innerHTML = "";
    if (users.length === 0) {
      const opt = document.createElement("option");
      opt.textContent = t("share.noUsers");
      opt.disabled = true;
      sel.appendChild(opt);
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    for (const u of users) {
      const opt = document.createElement("option");
      opt.value = u.username;
      const named = u.display_name && u.display_name !== u.username;
      opt.textContent =
        (named ? `${u.username} (${u.display_name})` : u.username) +
        (u.is_active ? "" : t("share.inactive"));
      sel.appendChild(opt);
    }
  }

  // ---------- key exchange (ENCRYPTION.md 5.5, DECISION 6) ----------

  // Trust on first use for *public* fingerprints: what is remembered here
  // is a hash of a published key - useful to nobody who steals it - and it
  // is the one thing this app keeps in localStorage. No key material ever
  // goes here (7, 11): the record below opens nothing.
  const PEER_FP_KEY = "fxcloud.peerfp";

  function cachedFingerprints() {
    try {
      return JSON.parse(localStorage.getItem(PEER_FP_KEY) || "{}");
    } catch (_) {
      return {};
    }
  }

  function rememberFingerprint(username, fingerprint) {
    const all = cachedFingerprints();
    all[username] = fingerprint;
    try {
      localStorage.setItem(PEER_FP_KEY, JSON.stringify(all));
    } catch (_) {
      /* private mode: TOFU then holds for this dialog, not across tabs */
    }
  }

  /**
   * Show the picked grantee's fingerprint as soon as they are picked - it is
   * meant to be compared *before* anything is handed over, not after.
   */
  async function showShareFingerprint() {
    const sel = document.getElementById("share-username");
    const fpEl = document.getElementById("share-fp");
    if (!sel || !fpEl) return;
    const username = sel.value.trim();
    if (!username) {
      fpEl.textContent = "";
      return;
    }
    try {
      const body = await api(`/api/keys/${encodeURIComponent(username)}`).then((r) => r.json());
      fpEl.textContent =
        t("share.fp", { user: username }) +
        FXEnc.formatFingerprint(body.key.fingerprint);
      fpEl.classList.remove("fp-warn");
    } catch (_) {
      fpEl.textContent = t("share.noEnc", { user: username });
    }
  }

  /**
   * The TOFU step before sealing anything to this user (DECISION 6): first
   * use is confirmed and remembered, a *changed* fingerprint is spelled out
   * as the risk it is. @returns {Promise<boolean>} false cancels the share.
   */
  async function confirmFingerprint(username, fingerprint) {
    const shown = FXEnc.formatFingerprint(fingerprint);
    const known = cachedFingerprints()[username];
    if (known && known !== fingerprint) {
      const fpEl = document.getElementById("share-fp");
      if (fpEl) {
        fpEl.textContent = t("share.changedShort", {
          new: shown,
          old: FXEnc.formatFingerprint(known),
        });
        fpEl.classList.add("fp-warn");
      }
      return confirm(
        t("share.confirmChanged", {
          user: username,
          before: FXEnc.formatFingerprint(known),
          now: shown,
        })
      );
    }
    rememberFingerprint(username, fingerprint);
    if (known) return true; // unchanged: nothing new to compare
    return confirm(t("share.confirmNew", { user: username, fp: shown }));
  }

  async function shareAdd() {
    if (shareEntries.length === 0) return;
    const username = document.getElementById("share-username").value.trim();
    if (!username) return;
    let mask = 0;
    document
      .querySelectorAll("#perm-checks input")
      .forEach((cb) => {
        if (cb.checked) mask |= Number(cb.value);
      });
    try {
      // Key exchange first (5.5): the grantee's public key decides whether
      // an envelope can be sealed at all, and its fingerprint is what the
      // two of you compare out of band before trusting it.
      let pubkey = null;
      try {
        const keyInfo = await api(`/api/keys/${encodeURIComponent(username)}`).then((r) =>
          r.json()
        );
        pubkey = keyInfo.key.public_key;
        if (!(await confirmFingerprint(username, keyInfo.key.fingerprint))) return;
      } catch (e) {
        if (e.status !== 404) throw e;
        // 404: no key row for this account. Plaintext shares still work and
        // cost nothing; anything encrypted below would stay unreadable for
        // them, so that much has to be said out loud.
        const keyed = shareEntries.filter((e) => FXEnc.isEncrypted(e) || e.is_dir);
        if (
          keyed.length > 0 &&
          !confirm(t("share.noKeyConfirm", { user: username }))
        ) {
          return;
        }
      }
      // Sealing needs this tab's keys. A folder may hold encrypted rows no
      // listing has shown us, so a folder share counts as keyed work too -
      // exactly like opening one would.
      const needsKeys = shareEntries.some((e) => FXEnc.isEncrypted(e) || e.is_dir);
      if (needsKeys && !(await FXEnc.requestKeys())) {
        alert(t("share.cancelled"));
        return;
      }
      // One envelope per item, never per selection: each record is wrapped
      // to its own row id, so two rows never share a blob (5.5).
      // Names at rest (N4): a flagged row whose content is not encrypted
      // has no key to wrap its label under - the server refuses that
      // shape too, but saying it here costs no round trip.
      const bareFlagged = shareEntries.filter(
        (e) => e.name_enc && !e.is_dir && !FXEnc.isEncrypted(e)
      );
      if (bareFlagged.length > 0) {
        alert(t("share.namesNoKey"));
        return;
      }
      const items = [];
      for (const entry of shareEntries) {
        const envelope = pubkey ? await FXEnc.shareEnvelope(entry, username, pubkey) : null;
        const display_name = await FXEnc.shareLabel(entry, username);
        items.push({
          file_id: entry.id,
          envelope: envelope || undefined,
          display_name: display_name || undefined,
        });
      }
      // One request for the whole selection (a single item is just an array
      // of one, so both paths stay identical).
      const res = await api("/api/shares/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items,
          username,
          permissions: mask,
        }),
      });
      const out = await res.json();
      if (shareEntries.length === 1) {
        await loadShareList();
      } else {
        document.getElementById("share-list").innerHTML =
          out.ok.length > 0
            ? '<div class="empty-small">' + t("share.result", {
                n: out.ok.length,
                m: shareEntries.length,
                user: escapeHtml(username),
              }) + "</div>"
            : '<div class="empty-small">' + t("share.nothing") + "</div>";
      }
      reportOutcome(out);
    } catch (e) {
      alert(e.message);
    }
  }

  async function logout() {
    try {
      await api("/api/logout", { method: "POST" });
    } catch (_) {}
    window.location.href = "/login";
  }

  // ---------- user menu + settings ----------
  //
  // The topbar name is a menu: settings behind it, sign-out at the bottom.
  // The settings live in one dialog with three parts - the account facts
  // (read-only), the display name and the theme (both PUT /api/me) and the
  // password (PUT /api/me/password, current password required so a borrowed
  // tab cannot lock the owner out).
  const settingsModal = document.getElementById("settings-modal");

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme === "dark" ? "dark" : "light";
  }

  function setUserMenu(open) {
    document.getElementById("user-dropdown").style.display = open ? "" : "none";
    document.getElementById("user-menu-btn").setAttribute("aria-expanded", String(open));
  }

  function setSettingsStatus(text, isError) {
    const el = document.getElementById("set-status");
    el.textContent = text || "";
    el.className = isError ? "settings-status error" : "settings-status";
  }

  function markThemeChoice(theme) {
    document.getElementById("theme-light").classList.toggle("active", theme !== "dark");
    document.getElementById("theme-dark").classList.toggle("active", theme === "dark");
  }

  // One settings pane at a time: the nav picks, the content column swaps.
  // Keeps the dialog short enough for any screen however many sessions or
  // passkeys the account holds. Scoped to this modal: the admin dialog
  // borrows the same nav classes for its own tabs.
  function activateSettingsTab(name) {
    settingsModal.querySelectorAll(".settings-nav-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.settingsTab === name);
    });
    settingsModal.querySelectorAll("[data-settings-panel]").forEach((pane) => {
      pane.hidden = pane.dataset.settingsPanel !== name;
    });
  }

  function openSettings() {
    setUserMenu(false);
    if (!meData) return;
    document.getElementById("set-username").textContent = meData.username;
    document.getElementById("set-since").textContent = new Date(
      meData.created_at
    ).toLocaleDateString(dateLocale());
    document.getElementById("set-storage").textContent =
      meData.used_bytes != null
        ? t("storage.of", {
            used: fmtBytes(meData.used_bytes),
            quota: fmtBytes(meData.quota_bytes),
          })
        : "";
    document.getElementById("set-name-input").value =
      meData.display_name || meData.username;
    // Retention bounds with their schema defaults when a row predates the
    // columns (a missing value is a migration that has not run yet, and 20 /
    // 180 are what the server would apply on the next insert anyway).
    document.getElementById("set-keep-n").value =
      meData.version_keep_n != null ? meData.version_keep_n : 20;
    document.getElementById("set-keep-days").value =
      meData.version_keep_days != null ? meData.version_keep_days : 180;
    markThemeChoice(meData.theme || "light");
    // The auto-unlock switch (server-side flag; the blob it controls stays
    // in this browser's localStorage - see setAutoUnlock below).
    document.getElementById("set-auto-unlock").checked = !!meData.auto_unlock;
    // The recovery mailbox (migration 027): the address and whether its
    // owner ever proved it - only a proven address can recover a
    // password, so an unconfirmed one is worth saying so about.
    document.getElementById("set-email").textContent =
      meData.email || t("settings.emailNone");
    document.getElementById("set-email-status").textContent = !meData.email
      ? "-"
      : meData.email_verified
        ? t("settings.emailVerified")
        : t("settings.emailPending");
    document.getElementById("set-email-input").value = meData.email || "";
    document.getElementById("set-email-pw").value = "";
    refreshEmailNudge();
    setSettingsStatus("");
    activateSettingsTab("account");
    settingsModal.style.display = "flex";
    loadPasskeys();
    loadSessions();
  }

  function closeSettings() {
    settingsModal.style.display = "none";
  }

  // ---------- phase 4: encrypt existing files (ENCRYPTION.md 12) ----------
  // The dialog drives FXEnc.migrateTree. Progress is a status line - the
  // same shape as the upload status - so the app keeps exactly one way of
  // showing "i of n, current name".
  const migrateModal = document.getElementById("migrate-modal");
  let migrateCancel = false;
  let migrateRunning = false;

  function migrateEl(id) {
    return document.getElementById(id);
  }

  function setMigrateMode(mode) {
    // "running" | "paused" | "idle": the primary button is Cancel while a
    // run is going, Continue when the quota stopped it, hidden when done.
    const primary = migrateEl("migrate-primary");
    if (mode === "idle") {
      primary.hidden = true;
      return;
    }
    const key = mode === "paused" ? "enc.migrate.continue" : "enc.migrate.cancel";
    primary.hidden = false;
    primary.dataset.i18n = key;
    primary.textContent = t(key);
  }

  function showMigrateSummary(res) {
    const summary = migrateEl("migrate-summary");
    let text = t("enc.migrate.done", {
      enc: String(res.encrypted),
      already: String(res.already),
      failed: String(res.failed.length),
    });
    if (res.failed.length) {
      const names =
        res.failed.slice(0, 6).join(", ") +
        (res.failed.length > 6 ? " (...)" : "");
      text += " " + t("enc.migrate.failed", { names: names });
    }
    summary.textContent = text;
    summary.hidden = false;
  }

  async function runMigrate(scope) {
    migrateCancel = false;
    migrateRunning = true;
    setMigrateMode("running");
    migrateEl("migrate-summary").hidden = true;
    migrateEl("migrate-status").textContent = t("enc.migrate.running");
    try {
      const res = await FXEnc.migrateTree(scope, {
        onProgress: (p) => {
          migrateEl("migrate-status").textContent = t("upload.at", {
            i: p.i,
            n: p.n,
            path: p.name,
          });
        },
        cancelled: () => migrateCancel,
      });
      if (migrateModal.style.display === "none") return;
      if (res.paused) {
        migrateEl("migrate-status").textContent = res.paused;
        showMigrateSummary(res);
        setMigrateMode("paused");
      } else if (res.cancelled) {
        migrateEl("migrate-status").textContent = t("enc.migrate.cancelled");
        showMigrateSummary(res);
        setMigrateMode("idle");
      } else {
        migrateEl("migrate-status").textContent = t("enc.migrate.idle");
        showMigrateSummary(res);
        setMigrateMode("idle");
      }
    } catch (e) {
      if (migrateModal.style.display !== "none") {
        migrateEl("migrate-status").textContent = e.message;
        setMigrateMode("idle");
      }
    } finally {
      migrateRunning = false;
      // The lock glyph of every migrated row changes with this listing.
      loadFiles(currentParent).catch(() => {});
    }
  }

  function migrateOnKey(e) {
    if (e.key === "Escape") closeMigrate();
  }

  function closeMigrate() {
    migrateCancel = true; // the run stops at its next row
    migrateModal.style.display = "none";
    document.removeEventListener("keydown", migrateOnKey);
  }

  async function openMigrate(scope, scopeLabel) {
    // A run that is winding down still owns migrateRunning: reopening
    // mid-flight would interleave two walks over the same tree.
    if (migrateRunning) return;
    if (!(await FXEnc.requestKeys())) return;
    migrateEl("migrate-title").dataset.i18n = "enc.migrate.title";
    migrateEl("migrate-title").textContent = t("enc.migrate.title");
    migrateEl("migrate-scope").textContent = scopeLabel || t("enc.migrate.all");
    migrateEl("migrate-summary").hidden = true;
    migrateEl("migrate-status").textContent = t("enc.migrate.idle");
    migrateModal.style.display = "flex";
    document.addEventListener("keydown", migrateOnKey);
    migrateEl("migrate-primary").onclick = () => {
      if (migrateRunning) {
        migrateCancel = true; // Cancel pressed
        return;
      }
      runMigrate(scope); // paused: continue
    };
    runMigrate(scope);
  }

  // ---------- phase6: re-key (ENCRYPTION.md5.6, DECISION4) ---------------

  function showRekeySummary(res) {
    const summary = migrateEl("migrate-summary");
    if (res.skipped) {
      summary.textContent = t("enc.rekey.nothing");
    } else {
      let text = t("enc.rekey.done", {
        folders: String(res.folders),
        grantees: String(res.grantees),
        failed: String(res.failed.length),
      });
      if (res.failed.length) {
        const names =
          res.failed.slice(0, 6).join(", ") + (res.failed.length > 6 ? " (...)" : "");
        text += " " + t("enc.migrate.failed", { names: names });
      }
      summary.textContent = text;
    }
    summary.hidden = false;
  }

  async function runRekey(scope) {
    migrateCancel = false;
    migrateRunning = true;
    setMigrateMode("running");
    migrateEl("migrate-summary").hidden = true;
    migrateEl("migrate-status").textContent = t("enc.rekey.running");
    try {
      const res = await FXEnc.rekeyTree(scope, {
        onProgress: (p) => {
          migrateEl("migrate-status").textContent = t("upload.at", {
            i: p.i,
            n: p.n,
            path: p.name,
          });
        },
        cancelled: () => migrateCancel,
      });
      if (migrateModal.style.display === "none") return;
      migrateEl("migrate-status").textContent = res.cancelled
        ? t("enc.migrate.cancelled")
        : t("enc.migrate.idle");
      showRekeySummary(res);
      setMigrateMode("idle");
    } catch (e) {
      if (migrateModal.style.display !== "none") {
        migrateEl("migrate-status").textContent = e.message;
        setMigrateMode("idle");
      }
    } finally {
      migrateRunning = false;
      // Every lock glyph and share row the walk touched changes with
      // this listing.
      loadFiles(currentParent).catch(() => {});
    }
  }

  async function openRekey(scope, scopeLabel) {
    if (migrateRunning) return;
    if (!(await FXEnc.requestKeys())) return;
    migrateEl("migrate-title").dataset.i18n = "enc.rekey.title";
    migrateEl("migrate-title").textContent = t("enc.rekey.title");
    migrateEl("migrate-scope").textContent = scopeLabel;
    migrateEl("migrate-summary").hidden = true;
    migrateEl("migrate-status").textContent = t("enc.migrate.idle");
    migrateModal.style.display = "flex";
    document.addEventListener("keydown", migrateOnKey);
    migrateEl("migrate-primary").onclick = () => {
      if (migrateRunning) {
        migrateCancel = true;
        return;
      }
      runRekey(scope);
    };
    runRekey(scope);
  }

  // ---------- phase6: explicit file-key rotation (DECISION5) -------------

  function showRotateSummary(res) {
    const summary = migrateEl("migrate-summary");
    let text = t("enc.rotate.done", {
      rotated: String(res.rotated),
      grantees: String(res.grantees),
      failed: String(res.failed.length),
    });
    if (res.failed.length) {
      const names =
        res.failed.slice(0, 6).join(", ") + (res.failed.length > 6 ? " (...)" : "");
      text += " " + t("enc.migrate.failed", { names: names });
    }
    summary.textContent = text;
    summary.hidden = false;
  }

  async function runRotate(entry) {
    migrateCancel = false;
    migrateRunning = true;
    setMigrateMode("running");
    migrateEl("migrate-summary").hidden = true;
    migrateEl("migrate-status").textContent = t("enc.rotate.running");
    try {
      const res = await FXEnc.rotateFileKey(entry, { cancelled: () => migrateCancel });
      if (migrateModal.style.display === "none") return;
      migrateEl("migrate-status").textContent = res.cancelled
        ? t("enc.migrate.cancelled")
        : t("enc.migrate.idle");
      showRotateSummary(res);
      setMigrateMode("idle");
    } catch (e) {
      if (migrateModal.style.display !== "none") {
        migrateEl("migrate-status").textContent = e.message;
        setMigrateMode("idle");
      }
    } finally {
      migrateRunning = false;
      loadFiles(currentParent).catch(() => {});
    }
  }

  async function openRotate(entry) {
    if (migrateRunning) return;
    if (!(await FXEnc.requestKeys())) return;
    migrateEl("migrate-title").dataset.i18n = "enc.rotate.title";
    migrateEl("migrate-title").textContent = t("enc.rotate.title");
    migrateEl("migrate-scope").textContent = entry.name;
    migrateEl("migrate-summary").hidden = true;
    migrateEl("migrate-status").textContent = t("enc.migrate.idle");
    migrateModal.style.display = "flex";
    document.addEventListener("keydown", migrateOnKey);
    migrateEl("migrate-primary").onclick = () => {
      if (migrateRunning) {
        migrateCancel = true;
        return;
      }
      runRotate(entry);
    };
    runRotate(entry);
  }

  // ---------- phase6: the names-at-rest walk (concepts/names.md N13) ----

  function showNamesSummary(res) {
    const summary = migrateEl("migrate-summary");
    let text = t("names.done", {
      rows: String(res.rows),
      failed: String(res.failed.length),
    });
    if (res.failed.length) {
      const names =
        res.failed.slice(0, 6).join(", ") + (res.failed.length > 6 ? " (...)" : "");
      text += " " + t("enc.migrate.failed", { names: names });
    }
    summary.textContent = text;
    summary.hidden = false;
  }

  async function runNames(entry, flag) {
    migrateCancel = false;
    migrateRunning = true;
    setMigrateMode("running");
    migrateEl("migrate-summary").hidden = true;
    migrateEl("migrate-status").textContent = flag ? t("names.enc") : t("names.dec");
    try {
      const res = await FXEnc.setNamesEncrypted(entry.id, flag, {
        onProgress: (p) => {
          migrateEl("migrate-status").textContent = t("upload.at", {
            i: p.i,
            n: p.n,
            path: p.name,
          });
        },
        cancelled: () => migrateCancel,
      });
      if (migrateModal.style.display === "none") return;
      migrateEl("migrate-status").textContent = res.cancelled
        ? t("enc.migrate.cancelled")
        : t("enc.migrate.idle");
      showNamesSummary(res);
      setMigrateMode("idle");
    } catch (e) {
      if (migrateModal.style.display !== "none") {
        migrateEl("migrate-status").textContent = e.message;
        setMigrateMode("idle");
      }
    } finally {
      migrateRunning = false;
      loadFiles(currentParent).catch(() => {});
    }
  }

  async function openNamesWalk(entry) {
    if (migrateRunning) return;
    if (!(await FXEnc.requestKeys())) return;
    migrateEl("migrate-title").dataset.i18n = "names.title";
    migrateEl("migrate-title").textContent = t("names.title");
    migrateEl("migrate-scope").textContent = t("enc.migrate.folder", { name: entry.name });
    migrateEl("migrate-summary").hidden = true;
    migrateEl("migrate-status").textContent = t("enc.migrate.idle");
    migrateModal.style.display = "flex";
    document.addEventListener("keydown", migrateOnKey);
    const flag = !entry.names_enc;
    migrateEl("migrate-primary").onclick = () => {
      if (migrateRunning) {
        migrateCancel = true;
        return;
      }
      runNames(entry, flag);
    };
    runNames(entry, flag);
  }

  // ---------- phase4: the recovery key on demand (ENCRYPTION.md 5.7) -----
  /** "This account has encryption set up" - the badge's other half,
   *  spelled without the enabled predicate: that name is pinned as the
   *  old write-gate phrasing (DECISION 11) and this is not a write gate. */
  function encryptionSetUp() {
    const s = FXEnc.status();
    return s === "locked" || s === "unlocked";
  }

  function setRecoveryStatus(text) {
    document.getElementById("recovery-status").textContent = text || "";
  }

  function groupRecoveryHex(hex) {
    return (hex.match(/.{1,16}/g) || []).join("\n");
  }

  /** Show a recovery key in the section and arm the download button. */
  function showRecoveryHex(hex) {
    const view = document.getElementById("recovery-view");
    view.textContent = groupRecoveryHex(hex);
    view.hidden = false;
    const dl = document.getElementById("recovery-dl");
    dl.hidden = false;
    dl.onclick = () => {
      const blob = new Blob([FX().recoveryFile(meData.username, hex)], {
        type: "text/plain",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "fxcloud-recovery-key.txt";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    };
  }

  /** Show the stored key again: passphrase in, hex out (5.7 phase4). */
  async function recoveryShow() {
    const input = document.getElementById("recovery-pass");
    if (!encryptionSetUp()) {
      setRecoveryStatus(t("recovery.none"));
      return;
    }
    if (!input.value) {
      setRecoveryStatus(t("recovery.wrongPass"));
      return;
    }
    try {
      const hex = await FXEnc.recoveryView(input.value);
      input.value = "";
      if (!hex) {
        // A row from before the column: there is no copy to show.
        setRecoveryStatus(t("recovery.absent"));
        return;
      }
      showRecoveryHex(hex);
      setRecoveryStatus(t("recovery.shown"));
    } catch (_) {
      setRecoveryStatus(t("recovery.wrongPass"));
    }
  }

  /** Issue a new key: the old one dies with the PUT (5.7 phase4). */
  async function recoveryRegenerate() {
    if (!encryptionSetUp()) {
      setRecoveryStatus(t("recovery.none"));
      return;
    }
    if (!window.confirm(t("recovery.confirm"))) return;
    const input = document.getElementById("recovery-pass");
    if (!input.value) {
      setRecoveryStatus(t("recovery.wrongPass"));
      return;
    }
    try {
      const hex = await FXEnc.recoveryRotate(input.value);
      input.value = "";
      showRecoveryHex(hex);
      setRecoveryStatus(t("recovery.rotated"));
    } catch (_) {
      setRecoveryStatus(t("recovery.wrongPass"));
    }
  }

  // Save the display name. The topbar label and the menu update at once -
  // the server answered with the saved row, so nothing here has to guess.
  // The recovery mailbox (migration 027): setting it mails a link, the
  // link proves the mailbox, and only a proven address can ever recover
  // a password. Changing the address needs the password - a borrowed
  // session must not be able to redirect the recovery path.
  async function saveEmail() {
    const email = document.getElementById("set-email-input").value.trim();
    const password = document.getElementById("set-email-pw").value;
    try {
      const res = await api("/api/me/email", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email, password: password }),
      });
      if (!res.ok) throw new Error(await res.text());
      meData = await res.json();
      openSettings();
      setSettingsStatus(t("settings.emailSaved"), false);
    } catch (e) {
      setSettingsStatus(t("settings.emailFailed"), true);
    }
  }

  async function resendEmail() {
    try {
      const res = await api("/api/me/email/resend", { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      setSettingsStatus(t("settings.emailSaved"), false);
    } catch (e) {
      setSettingsStatus(t("settings.emailFailed"), true);
    }
  }

  // The one-time nudge above the listing: without a mailbox on file the
  // self-service reset is out (the administrator can still hand out a
  // temporary password) - say so until the user acts or dismisses.
  function refreshEmailNudge() {
    const nudge = document.getElementById("email-nudge");
    if (!nudge || !meData) return;
    nudge.hidden = !!(meData.email || window.sessionStorage.getItem("fxcloud.nudge") === "off");
    document.getElementById("email-nudge-body").textContent = t("nudge.email");
  }

  async function saveDisplayName(name) {
    const trimmed = name.trim();
    if (!trimmed) {
      setSettingsStatus(t("settings.nameEmpty"), true);
      return;
    }
    try {
      const res = await api("/api/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ display_name: trimmed }),
      });
      meData = await res.json();
      document.getElementById("user-label").textContent =
        meData.display_name || meData.username;
      document.getElementById("set-name-input").value =
        meData.display_name || meData.username;
      setSettingsStatus(t("settings.nameSaved"));
    } catch (e) {
      setSettingsStatus(e.message, true);
    }
  }

  // The theme applies on click, before the server round trip: a setting that
  // repaints the whole page should not wait for the network. If the save is
  // refused the page snaps back to the stored value, so the visible theme
  // never drifts from what the account has.
  async function saveTheme(theme) {
    applyTheme(theme);
    markThemeChoice(theme);
    try {
      const res = await api("/api/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme }),
      });
      meData = await res.json();
      setSettingsStatus(t("settings.themeSaved"));
    } catch (e) {
      applyTheme(meData && meData.theme);
      markThemeChoice((meData && meData.theme) || "light");
      setSettingsStatus(e.message, true);
    }
  }

  // Version retention: the two bounds of one section save together, and 0
  // turns the respective bound off (the server rejects negatives). The
  // answer is the saved user row, so the stored values here never guess.
  async function saveVersioning() {
    const keepN = parseInt(document.getElementById("set-keep-n").value, 10);
    const keepDays = parseInt(document.getElementById("set-keep-days").value, 10);
    if (!Number.isFinite(keepN) || keepN < 0 || !Number.isFinite(keepDays) || keepDays < 0) {
      setSettingsStatus(t("settings.versioningHint"), true);
      return;
    }
    try {
      const res = await api("/api/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version_keep_n: keepN, version_keep_days: keepDays }),
      });
      meData = await res.json();
      setSettingsStatus(t("settings.versioningSaved"));
    } catch (e) {
      setSettingsStatus(e.message, true);
    }
  }

  async function savePassword(current, next) {
    if (next.length < 8) {
      setSettingsStatus(t("settings.passShort"), true);
      return;
    }
    // Deliberately not api(): a wrong current password is a 401, and api()
    // reads any 401 as "session over" and bounces to /login. Here the 401
    // means "that password is wrong" - it belongs under the form.
    try {
      const res = await fetch("/api/me/password", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: current, new_password: next }),
      });
      if (!res.ok) {
        let message;
        try {
          const body = await res.json();
          message = errMessage(res.status, body);
        } catch (_) {
          message = t("err.request_failed", { status: res.status });
        }
        throw new Error(message);
      }
      document.getElementById("set-pass-current").value = "";
      document.getElementById("set-pass-new").value = "";
      setSettingsStatus(t("settings.passChanged"));
    } catch (e) {
      setSettingsStatus(e.message, true);
    }
  }

  // ---------- passkeys (WebAuthn) ----------
  // The settings dialog manages the devices; the ceremony itself runs in
  // the browser via navigator.credentials, marshalled by
  // webauthn-client.js (shared with the login page). The server stores
  // only each device's public half, so removing one cannot lock anyone out
  // - the password keeps working, and the storage passphrase of
  // ENCRYPTION.md 5.7 is a separate matter entirely.

  async function loadPasskeys() {
    try {
      const res = await api("/api/me/passkeys");
      renderPasskeys(await res.json());
    } catch (e) {
      // 401 already bounced to /login inside api(); anything else belongs
      // in the dialog's status line.
      setSettingsStatus(e.message, true);
    }
  }

  function passkeySubtitle(pk) {
    const parts = [
      t("passkey.added", {
        date: new Date(pk.created_at).toLocaleDateString(dateLocale()),
      }),
    ];
    if (pk.last_used_at) {
      parts.push(
        t("passkey.lastUsed", {
          date: new Date(pk.last_used_at).toLocaleDateString(dateLocale()),
        })
      );
    }
    if (pk.transports && pk.transports.length) {
      parts.push(pk.transports.join(", "));
    }
    return parts.join(" - ");
  }

  function renderPasskeys(rows) {
    const list = document.getElementById("passkey-list");
    list.textContent = "";
    if (!rows.length) {
      const empty = document.createElement("p");
      empty.className = "passkey-empty";
      empty.textContent = t("passkey.empty");
      list.appendChild(empty);
      return;
    }
    for (const pk of rows) {
      const row = document.createElement("div");
      row.className = "passkey-row";

      const meta = document.createElement("div");
      meta.className = "passkey-meta";
      const label = document.createElement("span");
      label.className = "passkey-label";
      label.textContent = pk.label;
      const sub = document.createElement("span");
      sub.className = "passkey-sub";
      sub.textContent = passkeySubtitle(pk);
      meta.appendChild(label);
      meta.appendChild(sub);

      const actions = document.createElement("div");
      actions.className = "passkey-actions";
      const rename = document.createElement("button");
      rename.type = "button";
      rename.textContent = t("act.rename");
      rename.addEventListener("click", () => renamePasskey(pk));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "danger";
      remove.textContent = t("act.remove");
      remove.addEventListener("click", () => removePasskey(pk));
      actions.appendChild(rename);
      actions.appendChild(remove);

      row.appendChild(meta);
      row.appendChild(actions);
      list.appendChild(row);
    }
  }

  // Rename via prompt(): the field is edited rarely and briefly, and the
  // row it changes is right there on screen.
  async function renamePasskey(pk) {
    const next = prompt(t("passkey.renamePrompt"), pk.label);
    if (next === null) return;
    const trimmed = next.trim();
    if (!trimmed) {
      setSettingsStatus(t("passkey.nameEmpty"), true);
      return;
    }
    try {
      await api("/api/me/passkeys/" + pk.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: trimmed }),
      });
      setSettingsStatus(t("passkey.renamed"));
      await loadPasskeys();
    } catch (e) {
      setSettingsStatus(e.message, true);
    }
  }

  async function removePasskey(pk) {
    const sure = confirm(t("passkey.removeConfirm", { label: pk.label }));
    if (!sure) return;
    try {
      await api("/api/me/passkeys/" + pk.id, { method: "DELETE" });
      setSettingsStatus(t("passkey.removed"));
      await loadPasskeys();
    } catch (e) {
      setSettingsStatus(e.message, true);
    }
  }

  // Registration runs entirely in the browser: the server only ever sees
  // the attested public half. The label is asked up front so the list has
  // a name the moment the device answers.
  async function addPasskey() {
    if (
      !window.isSecureContext ||
      !navigator.credentials ||
      !navigator.credentials.create
    ) {
      setSettingsStatus(t("passkey.https"), true);
      return;
    }
    const label = prompt(t("passkey.namePrompt"), "Passkey");
    if (label === null) return;
    try {
      const startRes = await api("/api/passkeys/register/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const options = await startRes.json();
      let cred;
      try {
        cred = await navigator.credentials.create({
          publicKey: FxWebAuthn.createOptions(options),
        });
      } catch (err) {
        setSettingsStatus(
          err.name === "NotAllowedError" ? t("passkey.deviceRefused") : err.message,
          true
        );
        return;
      }
      if (!cred) {
        setSettingsStatus(t("passkey.cancelled"), true);
        return;
      }
      await api("/api/passkeys/register/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: label.trim() || "Passkey",
          credential: FxWebAuthn.credentialToJson(cred, "register"),
        }),
      });
      setSettingsStatus(t("passkey.addedStatus"));
      await loadPasskeys();
    } catch (e) {
      setSettingsStatus(e.message, true);
    }
  }

  // ---------- sessions (settings list, Audit.md F4) ----------
  // Same shape as the passkey list: the row names the device, the sub-line
  // carries the three dates. The server marks the row that belongs to this
  // cookie; every other row can be ended right here.
  async function loadSessions() {
    try {
      const res = await api("/api/me/sessions");
      renderSessions(await res.json());
    } catch (e) {
      // 401 already bounced to /login inside api(); anything else belongs
      // in the dialog's status line.
      setSettingsStatus(e.message, true);
    }
  }

  function sessionSubtitle(s) {
    return [
      t("settings.sessionCreated", {
        date: new Date(s.created_at).toLocaleDateString(dateLocale()),
      }),
      t("settings.sessionLastUsed", {
        date: new Date(s.last_seen_at).toLocaleDateString(dateLocale()),
      }),
      t("settings.sessionExpires", {
        date: new Date(s.expires_at).toLocaleDateString(dateLocale()),
      }),
    ].join(" - ");
  }

  function renderSessions(rows) {
    const list = document.getElementById("session-list");
    list.textContent = "";
    for (const s of rows) {
      const row = document.createElement("div");
      row.className = "session-row";

      const meta = document.createElement("div");
      meta.className = "session-meta";
      const label = document.createElement("span");
      label.className = "session-label";
      const device = s.user_agent || t("settings.sessionUnknown");
      label.textContent = s.current
        ? t("settings.sessionCurrent", { device })
        : device;
      const sub = document.createElement("span");
      sub.className = "session-sub";
      sub.textContent = sessionSubtitle(s);
      meta.appendChild(label);
      meta.appendChild(sub);
      row.appendChild(meta);

      // The current session's sign-out lives in the user menu; a row that
      // ends here would sign this very page out mid-click.
      if (!s.current) {
        const actions = document.createElement("div");
        actions.className = "session-actions";
        const end = document.createElement("button");
        end.type = "button";
        end.className = "danger";
        end.textContent = t("act.remove");
        end.addEventListener("click", () => revokeSession(s));
        actions.appendChild(end);
        row.appendChild(actions);
      }
      list.appendChild(row);
    }
  }

  async function revokeSession(s) {
    const device = s.user_agent || t("settings.sessionUnknown");
    if (!confirm(t("settings.sessionEndConfirm", { device }))) return;
    try {
      await api("/api/me/sessions/" + encodeURIComponent(s.sid), {
        method: "DELETE",
      });
      setSettingsStatus(t("settings.sessionEnded", { n: 1 }));
      await loadSessions();
    } catch (e) {
      setSettingsStatus(e.message, true);
    }
  }

  async function revokeOtherSessions() {
    if (!confirm(t("settings.sessionRevokeOthersConfirm"))) return;
    try {
      const res = await api("/api/me/sessions", { method: "DELETE" });
      const body = await res.json();
      setSettingsStatus(t("settings.sessionEnded", { n: body.ended }));
      await loadSessions();
    } catch (e) {
      setSettingsStatus(e.message, true);
    }
  }

  // ---------- user administration (admin accounts only) ----------
  // The "User administration" menu entry is only rendered for administrators
  // (see loadMe). The server is the real gate: every /api/admin call returns
  // 403 for a non-admin, so hiding the button is a convenience, not the
  // security. The table manages the three administrated properties - the
  // active flag, the admin role itself, and the quota - plus a password
  // reset that hands back a generated temporary password.
  const adminModal = document.getElementById("admin-modal");
  const resetModal = document.getElementById("reset-modal");

  function setAdminStatus(text, isError) {
    const el = document.getElementById("admin-status");
    el.textContent = text || "";
    el.className = isError ? "settings-status error" : "settings-status";
  }

  // The admin dialog mirrors the settings dialog's nav-plus-panes shape
  // (v0.1.6): accounts and groups used to stack into one tall column that
  // pushed Close below the fold. Scoped to this modal - the settings nav
  // carries the same classes.
  function activateAdminTab(name) {
    adminModal.querySelectorAll(".settings-nav-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.adminTab === name);
    });
    adminModal.querySelectorAll("[data-admin-panel]").forEach((pane) => {
      pane.hidden = pane.dataset.adminPanel !== name;
    });
  }

  function openAdmin() {
    setUserMenu(false);
    setAdminStatus("");
    activateAdminTab("users");
    adminModal.style.display = "flex";
    loadAdminUsers();
    loadAdminGroups();
  }

  function closeAdmin() {
    adminModal.style.display = "none";
  }

  // Quota is entered and stored in MiB in the dialog; the API speaks bytes.
  function mibFromBytes(bytes) {
    return Math.max(0, Math.round(bytes / 1048576));
  }

  async function loadAdminUsers() {
    try {
      const res = await api("/api/admin/users");
      renderAdminRows(await res.json());
    } catch (e) {
      setAdminStatus(e.message, true);
    }
  }

  // Build the table one row per account. The row carries the id and the
  // current flags as data-attributes so the click handler can read state
  // without re-deriving it from button text.
  function renderAdminRows(users) {
    const tbody = document.getElementById("admin-rows");
    tbody.innerHTML = "";
    // The pending counter above the table: inactive accounts are what
    // an operator opens this dialog to find, and an alphabetical list
    // hides them. Zero hides the badge entirely.
    const pending = users.filter((u) => !u.is_active).length;
    const badge = document.getElementById("admin-pending");
    badge.hidden = pending === 0;
    if (pending > 0) badge.textContent = t("admin.pendingCount", { n: pending });
    const myId = meData && meData.id;
    for (const u of users) {
      const tr = document.createElement("tr");
      tr.dataset.id = String(u.id);

      const tdUser = document.createElement("td");
      const nameWrap = document.createElement("div");
      nameWrap.className = "admin-user-name";
      const uname = document.createElement("span");
      uname.className = "uname";
      uname.textContent = u.username;
      nameWrap.appendChild(uname);
      if (u.display_name && u.display_name !== u.username) {
        const udisplay = document.createElement("span");
        udisplay.className = "udisplay";
        udisplay.textContent = u.display_name;
        nameWrap.appendChild(udisplay);
      }
      tdUser.appendChild(nameWrap);

      // The address the account is tied to - the recovery chain's whole
      // premise - and whether it is confirmed. An operator answering
      // "why did no reset mail arrive" starts exactly here.
      const tdEmail = document.createElement("td");
      tdEmail.className = "admin-email-cell";
      const addr = document.createElement("span");
      addr.className = "admin-email";
      addr.textContent = u.email || "–";
      tdEmail.appendChild(addr);
      const vBadge = document.createElement("span");
      vBadge.className = "admin-badge " + (u.email_verified ? "on" : "off");
      vBadge.textContent = u.email_verified
        ? t("admin.verified")
        : t("admin.unverified");
      tdEmail.appendChild(vBadge);

      const tdStatus = document.createElement("td");
      const statusBadge = document.createElement("span");
      statusBadge.className = "admin-badge " + (u.is_active ? "on" : "off");
      statusBadge.textContent = u.is_active ? t("admin.active") : t("admin.inactive");
      tdStatus.appendChild(statusBadge);

      const tdRole = document.createElement("td");
      const roleBadge = document.createElement("span");
      roleBadge.className = "admin-badge " + (u.is_admin ? "admin" : "member");
      roleBadge.textContent = u.is_admin ? t("admin.admin") : t("admin.member");
      tdRole.appendChild(roleBadge);

      const tdQuota = document.createElement("td");
      tdQuota.className = "admin-quota-cell";
      const quotaInput = document.createElement("input");
      quotaInput.type = "number";
      quotaInput.className = "admin-quota-input";
      quotaInput.min = "0";
      quotaInput.step = "1";
      quotaInput.value = String(mibFromBytes(u.quota_bytes));
      quotaInput.title = t("admin.quotaMiB");
      quotaInput.dataset.id = String(u.id);
      quotaInput.dataset.action = "quota";
      const usedEl = document.createElement("span");
      usedEl.className = "used";
      usedEl.textContent = t("admin.used", { size: fmtBytes(u.used_bytes) });
      tdQuota.appendChild(quotaInput);
      tdQuota.appendChild(document.createElement("br"));
      tdQuota.appendChild(usedEl);

      const tdActions = document.createElement("td");
      tdActions.className = "admin-actions-col";
      const actions = document.createElement("div");
      actions.className = "admin-row-actions";

      // Deactivate/activate. The button is hidden for the signed-in admin's
      // own row: the server refuses self-deactivation anyway, and a dead
      // button would only invite confusion.
      const statusBtn = document.createElement("button");
      statusBtn.type = "button";
      statusBtn.className = "btn secondary";
      statusBtn.dataset.id = String(u.id);
      statusBtn.dataset.action = "toggle-active";
      statusBtn.dataset.active = u.is_active ? "1" : "0";
      statusBtn.textContent = u.is_active ? t("admin.deactivate") : t("admin.activate");
      if (u.id === myId) statusBtn.style.display = "none";
      actions.appendChild(statusBtn);

      const roleBtn = document.createElement("button");
      roleBtn.type = "button";
      roleBtn.className = "btn secondary";
      roleBtn.dataset.id = String(u.id);
      roleBtn.dataset.action = "toggle-admin";
      roleBtn.dataset.admin = u.is_admin ? "1" : "0";
      roleBtn.textContent = u.is_admin ? t("admin.revoke") : t("admin.make");
      actions.appendChild(roleBtn);

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "btn secondary";
      resetBtn.dataset.id = String(u.id);
      resetBtn.dataset.action = "reset-password";
      resetBtn.textContent = t("admin.resetPw");
      actions.appendChild(resetBtn);

      // The GDPR erasure (concepts/android.md, account erasure): the
      // server has the real rules (no self-delete, no last admin, no
      // group content left) - this button only asks first.
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn secondary";
      delBtn.dataset.id = String(u.id);
      delBtn.dataset.action = "delete-user";
      delBtn.textContent = t("admin.deleteUser");
      if (u.id === myId) delBtn.style.display = "none";
      actions.appendChild(delBtn);

      tdActions.appendChild(actions);

      tr.appendChild(tdUser);
      tr.appendChild(tdEmail);
      tr.appendChild(tdStatus);
      tr.appendChild(tdRole);
      tr.appendChild(tdQuota);
      tr.appendChild(tdActions);
      tbody.appendChild(tr);
    }
  }

  async function adminPut(id, body) {
    return api(`/api/admin/users/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  // One delegated click handler for every per-row action button.
  document.getElementById("admin-rows").addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const id = Number(btn.dataset.id);
    const action = btn.dataset.action;
    setAdminStatus("");
    try {
      if (action === "toggle-active") {
        // Flip the flag the button currently reflects (from data, not text).
        await adminPut(id, { is_active: btn.dataset.active !== "1" });
        await loadAdminUsers();
      } else if (action === "toggle-admin") {
        await adminPut(id, { is_admin: btn.dataset.admin !== "1" });
        await loadAdminUsers();
      } else if (action === "reset-password") {
        const res = await api(`/api/admin/users/${id}/password`, { method: "POST" });
        const data = await res.json();
        showResetModal(data.username, data.temporary_password);
      } else if (action === "delete-user") {
        if (!confirm(t("admin.deleteUserConfirm"))) return;
        await api(`/api/admin/users/${id}`, { method: "DELETE" });
        await loadAdminUsers();
      }
    } catch (err) {
      setAdminStatus(err.message, true);
    }
  });

  // The quota field saves on change (Enter or leaving the field).
  document.getElementById("admin-rows").addEventListener("change", async (e) => {
    const input = e.target.closest('input[data-action="quota"]');
    if (!input) return;
    const id = Number(input.dataset.id);
    const mib = Number(input.value);
    if (!Number.isFinite(mib) || mib < 0) {
      setAdminStatus(t("admin.quotaBad"), true);
      return;
    }
    setAdminStatus("");
    try {
      await adminPut(id, { quota_bytes: Math.round(mib * 1048576) });
      await loadAdminUsers();
    } catch (err) {
      setAdminStatus(err.message, true);
    }
  });

  // ---------- group folders (admin dialog, concepts/groups.md section 6) ----------
  //
  // Same shape as the user table above: a list the handlers read their state
  // from via data-attributes, reloaded after every round trip. The status
  // line is the shared one - one dialog, one voice for errors.

  // The member picker's accounts: the admin list (self included - a
  // manager may add themselves as a member too), loaded with the
  // groups so a card never asks for a typed username.
  let groupUsers = [];
  async function loadAdminGroups() {
    try {
      const [groups, users] = await Promise.all([
        api("/api/admin/groups").then((r) => r.json()),
        api("/api/admin/users").then((r) => r.json()),
      ]);
      groupUsers = users;
      renderGroupRows(groups);
    } catch (e) {
      setAdminStatus(e.message, true);
    }
  }

  // One card per group: name, quota against consumption, the member list
  // with roles, and the add-a-member row. Buttons carry their action as a
  // data-attribute; ids come from the card, so a re-render never invalidates
  // a click that is already in flight.
  function renderGroupRows(groups) {
    const list = document.getElementById("group-rows");
    list.innerHTML = "";
    if (groups.length === 0) {
      const empty = document.createElement("p");
      empty.className = "group-empty";
      empty.textContent = t("group.empty");
      list.appendChild(empty);
      return;
    }
    for (const g of groups) {
      const card = document.createElement("div");
      card.className = "group-card";
      card.dataset.gid = String(g.id);

      const head = document.createElement("div");
      head.className = "group-head";
      const name = document.createElement("span");
      name.className = "gname";
      name.textContent = g.name;
      head.appendChild(name);

      const quota = document.createElement("input");
      quota.type = "number";
      quota.min = "0";
      quota.step = "1";
      quota.className = "admin-quota-input";
      quota.value = String(mibFromBytes(g.quota_bytes));
      quota.title = t("admin.quotaMiB");
      quota.dataset.action = "group-quota";
      head.appendChild(quota);

      const used = document.createElement("span");
      used.className = "gused";
      used.textContent = t("admin.used", { size: fmtBytes(g.used_bytes) });
      head.appendChild(used);

      const grow = document.createElement("div");
      grow.className = "grow";
      head.appendChild(grow);

      const renameBtn = document.createElement("button");
      renameBtn.type = "button";
      renameBtn.className = "btn secondary";
      renameBtn.dataset.action = "group-rename";
      renameBtn.textContent = t("group.rename");
      head.appendChild(renameBtn);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn secondary";
      delBtn.dataset.action = "group-delete";
      delBtn.textContent = t("group.delete");
      head.appendChild(delBtn);
      card.appendChild(head);

      const members = document.createElement("div");
      members.className = "group-members";
      for (const m of g.members) {
        const row = document.createElement("div");
        row.className = "group-member";
        const who = document.createElement("span");
        who.className = "gwho";
        who.textContent =
          m.display_name && m.display_name !== m.username
            ? m.display_name + " (" + m.username + ")"
            : m.username;
        row.appendChild(who);

        const badge = document.createElement("span");
        badge.className = "admin-badge " + (m.role === GROUP_MANAGER ? "admin" : "member");
        badge.textContent =
          m.role === GROUP_MANAGER ? t("group.manager") : t("group.member");
        row.appendChild(badge);

        const roleBtn = document.createElement("button");
        roleBtn.type = "button";
        roleBtn.className = "btn secondary";
        roleBtn.dataset.action = "member-role";
        roleBtn.dataset.uid = String(m.user_id);
        roleBtn.dataset.role = String(m.role);
        roleBtn.textContent =
          m.role === GROUP_MANAGER ? t("group.makeMember") : t("group.makeManager");
        row.appendChild(roleBtn);

        const rmBtn = document.createElement("button");
        rmBtn.type = "button";
        rmBtn.className = "btn secondary";
        rmBtn.dataset.action = "member-remove";
        rmBtn.dataset.uid = String(m.user_id);
        rmBtn.textContent = t("act.remove");
        row.appendChild(rmBtn);

        members.appendChild(row);
      }
      card.appendChild(members);

      const add = document.createElement("div");
      add.className = "group-add";
      const uname = document.createElement("select");
      uname.dataset.action = "member-username";
      const pick = document.createElement("option");
      pick.value = "";
      pick.textContent = t("group.pickUser");
      pick.disabled = true;
      pick.selected = true;
      uname.appendChild(pick);
      const taken = new Set((g.members || []).map((m) => m.username));
      for (const u of groupUsers) {
        if (!u.is_active || taken.has(u.username)) continue;
        const opt = document.createElement("option");
        opt.value = u.username;
        opt.textContent =
          u.display_name && u.display_name !== u.username
            ? u.username + " (" + u.display_name + ")"
            : u.username;
        uname.appendChild(opt);
      }
      add.appendChild(uname);
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "btn secondary";
      addBtn.dataset.action = "member-add";
      addBtn.textContent = t("group.addMember");
      add.appendChild(addBtn);
      card.appendChild(add);

      list.appendChild(card);
    }
  }

  function groupPut(gid, body) {
    return api(`/api/admin/groups/${gid}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  // After any membership or group change my own view may have changed too
  // (I can be added, removed, made manager), so the member-side list and
  // the toolbar follow every reload.
  async function reloadAfterGroupChange() {
    await loadAdminGroups();
    await loadMyGroups();
    renderToolbar();
  }

  // One delegated handler for every group card action.
  document.getElementById("group-rows").addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const card = btn.closest(".group-card");
    const gid = Number(card.dataset.gid);
    const action = btn.dataset.action;
    setAdminStatus("");
    try {
      if (action === "group-rename") {
        const current = card.querySelector(".gname").textContent;
        const name = prompt(t("group.rename"), current);
        if (!name || !name.trim() || name.trim() === current) return;
        await groupPut(gid, { name: name.trim() });
      } else if (action === "group-delete") {
        const name = card.querySelector(".gname").textContent;
        if (!confirm(t("group.deleteConfirm", { name }))) return;
        await api(`/api/admin/groups/${gid}`, { method: "DELETE" });
      } else if (action === "member-add") {
        const uname = card.querySelector('[data-action="member-username"]');
        const username = uname.value.trim();
        if (!username) return;
        await api(`/api/admin/groups/${gid}/members`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: username, role: 0 }),
        });
      } else if (action === "member-role") {
        const role = btn.dataset.role === "1" ? 0 : 1;
        await api(`/api/admin/groups/${gid}/members/${btn.dataset.uid}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: role }),
        });
      } else if (action === "member-remove") {
        await api(`/api/admin/groups/${gid}/members/${btn.dataset.uid}`, {
          method: "DELETE",
        });
      } else {
        return;
      }
      await reloadAfterGroupChange();
    } catch (err) {
      setAdminStatus(err.message, true);
    }
  });

  // The group quota saves on change, like the user quota above.
  document.getElementById("group-rows").addEventListener("change", async (e) => {
    const input = e.target.closest('input[data-action="group-quota"]');
    if (!input) return;
    const gid = Number(input.closest(".group-card").dataset.gid);
    const mib = Number(input.value);
    if (!Number.isFinite(mib) || mib < 0) {
      setAdminStatus(t("admin.quotaBad"), true);
      return;
    }
    setAdminStatus("");
    try {
      await groupPut(gid, { quota_bytes: Math.round(mib * 1048576) });
      await loadAdminGroups();
    } catch (err) {
      setAdminStatus(err.message, true);
    }
  });

  // Create a group. The creator becomes its first manager (server-side), so
  // a fresh group is never left without anybody who may add members or hand
  // out folder keys.
  document.getElementById("group-new-btn").addEventListener("click", async () => {
    const nameEl = document.getElementById("group-new-name");
    const quotaEl = document.getElementById("group-new-quota");
    const name = nameEl.value.trim();
    const mib = Number(quotaEl.value);
    if (!name) return;
    if (!Number.isFinite(mib) || mib < 0) {
      setAdminStatus(t("admin.quotaBad"), true);
      return;
    }
    setAdminStatus("");
    try {
      const g = await api("/api/admin/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name, quota_bytes: Math.round(mib * 1048576) }),
      }).then((r) => r.json());
      nameEl.value = "";
      setAdminStatus(t("group.created", { name: g.name }));
      await reloadAfterGroupChange();
    } catch (err) {
      setAdminStatus(err.message, true);
    }
  });

  // Show the freshly generated temporary password once, for the admin to
  // copy. It is never retrievable again, so the dialog is the only place it
  // appears.
  function showResetModal(username, password) {
    document.getElementById("reset-user").textContent = t("reset.user", { user: username });
    document.getElementById("reset-pass").textContent = password;
    resetModal.style.display = "flex";
  }

  function closeResetModal() {
    resetModal.style.display = "none";
  }

  document.getElementById("reset-copy-btn").addEventListener("click", async () => {
    const pass = document.getElementById("reset-pass").textContent;
    try {
      await navigator.clipboard.writeText(pass);
    } catch (_) {
      // Clipboard can be unavailable (insecure context); the code element is
      // selectable, so the user can still copy it by hand.
    }
  });

  // ---------- group folder bootstrap (member side) ----------
  //
  // The root listing's "New group folder...": pick one of your groups, name
  // the folder, and the server attributes the row - the creator stays the
  // owner for the audit trail, the group pays the quota (concepts/groups.md
  // section 6). The button that opens this is only shown where it applies
  // (renderToolbar), so an empty picker is a stale page, not a path.
  const gfolderModal = document.getElementById("gfolder-modal");

  function setGfolderStatus(text, isError) {
    const el = document.getElementById("gfolder-status");
    el.textContent = text || "";
    el.className = isError ? "settings-status error" : "settings-status";
  }

  function openGfolderDialog() {
    const sel = document.getElementById("gfolder-group");
    sel.innerHTML = "";
    if (myGroups.length === 0) {
      // Belt and braces: the toolbar button is already hidden without
      // groups, so this is a stale page - say so instead of showing an
      // empty picker that would post nowhere.
      setGfolderStatus(t("group.noGroups"), true);
      gfolderModal.style.display = "flex";
      return;
    }
    for (const g of myGroups) {
      const opt = document.createElement("option");
      opt.value = String(g.id);
      opt.textContent = g.name;
      sel.appendChild(opt);
    }
    document.getElementById("gfolder-name").value = "";
    setGfolderStatus("");
    gfolderModal.style.display = "flex";
    if (myGroups.length > 0) document.getElementById("gfolder-name").focus();
  }

  function closeGfolderDialog() {
    gfolderModal.style.display = "none";
  }

  async function createGroupFolder() {
    const sel = document.getElementById("gfolder-group");
    const gid = Number(sel.value);
    const name = document.getElementById("gfolder-name").value.trim();
    if (!name || !Number.isFinite(gid)) return;
    setGfolderStatus("");
    try {
      await api("/api/files/folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parent_id: null, group: gid, name: name }),
      });
      closeGfolderDialog();
      await loadFiles(null);
    } catch (e) {
      setGfolderStatus(e.message, true);
    }
  }

  // ---------- folder key distribution (managers) ----------
  //
  // One row per (top-level folder, member) pair without an envelope yet
  // (concepts/groups.md section 5). Wrapping runs in this tab - the server
  // only ever stores the sealed blob, and only a manager may post one.
  const distribModal = document.getElementById("distrib-modal");

  function setDistribStatus(text, isError) {
    const el = document.getElementById("distrib-status");
    el.textContent = text || "";
    el.className = isError ? "settings-status error" : "settings-status";
  }

  function openDistributeDialog(entry) {
    const group = myGroups.find((g) => g.id === entry.owner_group_id);
    if (!group) return;
    distribEntry = entry;
    distribGroupId = group.id;
    document.getElementById("distrib-folder").textContent =
      t("group.distributeFolder", { name: entry.name });
    setDistribStatus("");
    distribModal.style.display = "flex";
    loadDistribRows();
  }

  function closeDistribDialog() {
    distribModal.style.display = "none";
    distribEntry = null;
    distribGroupId = null;
  }

  async function loadDistribRows() {
    const rows = document.getElementById("distrib-rows");
    rows.innerHTML = "";
    let pending;
    try {
      pending = await api(`/api/groups/${distribGroupId}/keys/pending`).then((r) => r.json());
    } catch (e) {
      setDistribStatus(e.message, true);
      return;
    }
    // A plaintext folder has no key to wrap; the pending list would still
    // name every member, so say what has to happen first instead.
    if (!FXEnc.isEncrypted(distribEntry)) {
      const hint = document.createElement("p");
      hint.className = "distrib-empty";
      hint.textContent = t("group.plainFolder");
      rows.appendChild(hint);
      return;
    }
    if (pending.length === 0) {
      const done = document.createElement("p");
      done.className = "distrib-empty";
      done.textContent = t("group.allSet");
      rows.appendChild(done);
      return;
    }
    for (const p of pending) {
      const row = document.createElement("div");
      row.className = "distrib-row";
      const who = document.createElement("span");
      who.className = "distrib-user";
      who.textContent =
        p.display_name && p.display_name !== p.username
          ? p.display_name + " (" + p.username + ")"
          : p.username;
      row.appendChild(who);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn secondary";
      btn.textContent = t("group.wrap");
      btn.dataset.uid = String(p.user_id);
      btn.dataset.uname = p.username;
      if (!p.has_public_key) {
        // The member has not set up encryption: there is no public key to
        // seal against, so the button says why instead of failing later.
        btn.disabled = true;
        btn.title = t("group.noPublicKey");
      }
      row.appendChild(btn);
      rows.appendChild(row);
    }
  }

  // Wrap one member's envelope: fetch their public key, seal the folder's
  // key record to it (same envelope shape and AAD as a share's, so the
  // member's tab opens it through the same key map), post the blob.
  document.getElementById("distrib-rows").addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-uid]");
    if (!btn || btn.disabled) return;
    setDistribStatus("");
    try {
      if (!(await FXEnc.requestKeys())) {
        setDistribStatus(t("group.needUnlock"), true);
        return;
      }
      const username = btn.dataset.uname;
      const keyInfo = await api(`/api/keys/${encodeURIComponent(username)}`).then((r) =>
        r.json()
      );
      const envelope = await FXEnc.shareEnvelope(
        distribEntry,
        username,
        keyInfo.key.public_key
      );
      await api(`/api/groups/${distribGroupId}/keys`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          file_id: distribEntry.id,
          user_id: Number(btn.dataset.uid),
          envelope: envelope,
        }),
      });
      await loadDistribRows();
    } catch (err) {
      setDistribStatus(err.message, true);
    }
  });

  // ---------- wire up ----------
  document.getElementById("new-folder-btn").addEventListener("click", newFolder);
  document.getElementById("new-file-btn").addEventListener("click", newFile);
  document.getElementById("upload-btn").addEventListener("click", () => fileInput.click());
  document.getElementById("upload-folder-btn").addEventListener("click", () =>
    folderInput.click()
  );
  document.getElementById("logout-btn").addEventListener("click", logout);
  // The guide: a plain page in the reader's language (the cookie i18n
  // keeps in sync decides which), same tab so Back works as expected.
  document.getElementById("help-btn").addEventListener("click", () => {
    window.location.href = "/help";
  });
  // The folder view dropdown (the testers' wish): the choice is direct,
  // remembered like Show hidden - and the last listing repaints without
  // a round trip.
  document.getElementById("view-select").addEventListener("change", (e) => {
    // Switching views answers "show me the folder again" - the query
    // leaves with it, and the refetch renders for the new view (the
    // stale results must not show up as tiles).
    if (searchActive) {
      document.getElementById("search-input").value = "";
      searchSeq++;
      searchActive = false;
      viewMode = e.target.value;
      try {
        window.localStorage.setItem("fxcloud.view", viewMode);
      } catch (err) {
        /* private mode: the choice simply does not survive */
      }
      loadFiles(currentParent).catch((err) => alert(err.message));
      return;
    }
    viewMode = e.target.value;
    try {
      window.localStorage.setItem("fxcloud.view", viewMode);
    } catch (err) {
      /* private mode: the choice simply does not survive */
    }
    renderGrid(lastEntries);
  });
  // About: version from the endpoint, the author block static. The web
  // is the server, so the version it reports is this build's.
  const aboutModal = document.getElementById("about-modal");
  let aboutVersion = "";
  function openAbout() {
    aboutModal.style.display = "flex";
    document.getElementById("about-version").textContent =
      aboutVersion ? "Version " + aboutVersion : "";
    if (!aboutVersion) {
      api("/api/version")
        .then((r) => r.json())
        .then((d) => {
          aboutVersion = d.version || "";
          if (aboutModal.style.display !== "none") {
            document.getElementById("about-version").textContent =
              "Version " + aboutVersion;
          }
        })
        .catch(() => {});
    }
  }
  document.getElementById("about-btn").addEventListener("click", () => {
    setUserMenu(false);
    openAbout();
  });
  document.getElementById("about-close-btn").addEventListener("click", () => {
    aboutModal.style.display = "none";
  });
  document.getElementById("about-github-btn").addEventListener("click", () => {
    window.open("https://github.com/floyd54/fxcloud", "_blank", "noopener");
  });
  document.getElementById("about-guide-btn").addEventListener("click", () => {
    window.location.href = "/help";
  });
  // User menu + settings.
  document.getElementById("user-menu-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    const dd = document.getElementById("user-dropdown");
    setUserMenu(dd.style.display === "none");
  });
  // Close the dropdown on outside clicks and Escape (same as the row menu).
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".user-menu")) setUserMenu(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") setUserMenu(false);
  });
  document.getElementById("user-settings-btn").addEventListener("click", openSettings);
  document.getElementById("set-close-btn").addEventListener("click", closeSettings);
  // The nav column picks the pane (event delegation: the nav is static
  // markup, but delegation keeps it robust if points are ever added).
  settingsModal.addEventListener("click", (e) => {
    const navBtn = e.target.closest(".settings-nav-btn");
    if (navBtn) activateSettingsTab(navBtn.dataset.settingsTab);
  });
  settingsModal.addEventListener("click", (e) => {
    if (e.target === settingsModal) closeSettings();
  });
  document.getElementById("set-name-form").addEventListener("submit", (e) => {
    e.preventDefault();
    saveDisplayName(document.getElementById("set-name-input").value);
  });
  document.getElementById("set-email-form").addEventListener("submit", (e) => {
    e.preventDefault();
    saveEmail();
  });
  document.getElementById("set-email-resend").addEventListener("click", resendEmail);
  // The tester's channel: the note goes to the admin's mailbox with its
  // sender named (field report: "surprisingly little feedback" - the
  // channel had not existed). The ticked items are the checklist.
  function openFeedback() {
    setUserMenu(false);
    document.getElementById("feedback-text").value = "";
    for (const c of ["videos", "share", "reset", "office"]) {
      document.getElementById("fb-" + c).checked = false;
    }
    setFeedbackStatus("", false);
    updateFeedbackSend();
    document.getElementById("feedback-modal").style.display = "";
  }

  function setFeedbackStatus(text, isError) {
    const el = document.getElementById("feedback-status");
    el.textContent = text || "";
    el.className = isError ? "settings-status error" : "settings-status";
  }

  function closeFeedback() {
    document.getElementById("feedback-modal").style.display = "none";
  }

  async function sendFeedback() {
    const tried = ["videos", "share", "reset", "office"].filter(
      (c) => document.getElementById("fb-" + c).checked
    );
    const text = document.getElementById("feedback-text").value.trim();
    if (!text && tried.length === 0) {
      // Unreachable with the button's own gate below - said anyway,
      // because the button is not the only way to submit.
      setFeedbackStatus(t("feedback.failed"), true);
      return;
    }
    try {
      const res = await api("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text, tried: tried }),
      });
      if (!res.ok) throw new Error(await res.text());
      setFeedbackStatus(t("feedback.sent"), false);
      // The thank-you is the receipt: seen, then the dialog gets out of
      // the way (field report: "you cannot get out of the form").
      setTimeout(closeFeedback, 1200);
    } catch (e) {
      setFeedbackStatus(t("feedback.failed"), true);
    }
  }

  // The send gate: a ticked box alone is a note (field report - "a note
  // should not be required"), and with the gate the server's
  // "nothing to send" answer is unreachable.
  function updateFeedbackSend() {
    const text = document.getElementById("feedback-text").value.trim();
    const any = ["videos", "share", "reset", "office"].some(
      (c) => document.getElementById("fb-" + c).checked
    );
    document.getElementById("feedback-send").disabled = !text && !any;
  }

  document.getElementById("feedback-btn").addEventListener("click", openFeedback);
  document.getElementById("feedback-send").addEventListener("click", sendFeedback);
  document.getElementById("feedback-close").addEventListener("click", closeFeedback);
  for (const id of ["fb-videos", "fb-share", "fb-reset", "fb-office", "feedback-text"]) {
    document.getElementById(id).addEventListener("input", updateFeedbackSend);
    document.getElementById(id).addEventListener("change", updateFeedbackSend);
  }
  const feedbackModal = document.getElementById("feedback-modal");
  feedbackModal.addEventListener("click", (e) => {
    if (e.target === feedbackModal) closeFeedback();
  });
  document.getElementById("email-nudge-dismiss").addEventListener("click", () => {
    try {
      window.sessionStorage.setItem("fxcloud.nudge", "off");
    } catch (err) {
      /* private mode: the nudge simply returns next load */
    }
    refreshEmailNudge();
  });
  document.getElementById("set-versioning-form").addEventListener("submit", (e) => {
    e.preventDefault();
    saveVersioning();
  });
  document.getElementById("set-migrate").addEventListener("click", () => {
    openMigrate(null);
  });
  document.getElementById("migrate-close").addEventListener("click", closeMigrate);
  document.getElementById("migrate-modal").addEventListener("click", (e) => {
    if (e.target === migrateModal) closeMigrate();
  });
  document.getElementById("recovery-form").addEventListener("submit", (e) => {
    e.preventDefault();
    recoveryShow();
  });
  document.getElementById("recovery-regen").addEventListener("click", recoveryRegenerate);
  // The switch saves server-side (it travels with the account) and takes
  // effect for THIS tab at once: off drops the stored device blob, on
  // stores one while the tab is unlocked.
  document.getElementById("set-auto-unlock").addEventListener("change", async (e) => {
    const on = e.target.checked;
    try {
      const res = await api("/api/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ auto_unlock: on }),
      });
      meData = await res.json();
      await FXEnc.setAutoUnlock(on);
    } catch (err) {
      e.target.checked = !on; // the checkbox must not outlie the server
      alert(err.message);
    }
  });
  document.getElementById("versions-close-btn").addEventListener("click", closeVersionsDialog);
  document.getElementById("versions-modal").addEventListener("click", (e) => {
    if (e.target === document.getElementById("versions-modal")) closeVersionsDialog();
  });
  document.getElementById("theme-light").addEventListener("click", () => saveTheme("light"));
  document.getElementById("theme-dark").addEventListener("click", () => saveTheme("dark"));
  document.getElementById("set-pass-form").addEventListener("submit", (e) => {
    e.preventDefault();
    savePassword(
      document.getElementById("set-pass-current").value,
      document.getElementById("set-pass-new").value
    );
  });
  document.getElementById("passkey-add-btn").addEventListener("click", addPasskey);
  document
    .getElementById("session-others-btn")
    .addEventListener("click", revokeOtherSessions);
  // User administration (only rendered for admins).
  document.getElementById("user-admin-btn").addEventListener("click", openAdmin);
  document.getElementById("admin-close-btn").addEventListener("click", closeAdmin);
  adminModal.addEventListener("click", (e) => {
    if (e.target === adminModal) closeAdmin();
  });
  // The nav column picks the pane (event delegation, as in the settings
  // dialog above).
  adminModal.addEventListener("click", (e) => {
    const navBtn = e.target.closest(".settings-nav-btn");
    if (navBtn) activateAdminTab(navBtn.dataset.adminTab);
  });
  document.getElementById("reset-close-btn").addEventListener("click", closeResetModal);
  // Group folder bootstrap + key distribution dialogs.
  document.getElementById("new-group-btn").addEventListener("click", openGfolderDialog);
  document.getElementById("gfolder-cancel-btn").addEventListener("click", closeGfolderDialog);
  document.getElementById("gfolder-create-btn").addEventListener("click", createGroupFolder);
  document.getElementById("gfolder-name").addEventListener("keydown", (e) => {
    if (e.key === "Enter") createGroupFolder();
  });
  document.getElementById("distrib-close-btn").addEventListener("click", closeDistribDialog);
  resetModal.addEventListener("click", (e) => {
    if (e.target === resetModal) closeResetModal();
  });
  // Share dialog.
  document.getElementById("share-add-btn").addEventListener("click", shareAdd);
  document.getElementById("share-close-btn").addEventListener("click", closeShareDialog);
  document.getElementById("public-create-btn").addEventListener("click", createPublicLink);
  document.getElementById("public-copy-btn").addEventListener("click", copyPublicUrl);
  document.getElementById("share-username").addEventListener("keydown", (e) => {
    if (e.key === "Enter") shareAdd();
  });
  document.getElementById("share-username").addEventListener("change", () => {
    showShareFingerprint();
  });
  shareModal.addEventListener("click", (e) => {
    if (e.target === shareModal) closeShareDialog();
  });
  // Move/Copy destination picker.
  document.getElementById("transfer-cancel").addEventListener("click", closeTransferDialog);
  document.getElementById("transfer-confirm").addEventListener("click", transferConfirm);
  transferModal.addEventListener("click", (e) => {
    if (e.target === transferModal) closeTransferDialog();
  });
  // File preview (lightbox).
  document.getElementById("preview-close-btn").addEventListener("click", closePreview);
  previewModal.addEventListener("click", (e) => {
    if (e.target === previewModal) closePreview();
  });
  // The gallery arrows step on click - the main way through a gallery.
  document.getElementById("preview-prev-btn").addEventListener("click", () => stepPreview(-1));
  document.getElementById("preview-next-btn").addEventListener("click", () => stepPreview(1));
  // Arrow keys walk the gallery while the lightbox is open - but never
  // while the caret sits in the editor or an input, where arrows move text.
  document.addEventListener("keydown", (e) => {
    if (previewModal.style.display !== "flex") return;
    const el = e.target;
    if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepPreview(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      stepPreview(1);
    }
  });
  // Multi-selection: header checkbox selects the whole listing (deselecting
  // it clears everything, including a partial selection).
  document.getElementById("select-all").addEventListener("change", (e) => {
    const on = e.target.checked;
    currentEntries.forEach((entry) => setSelected(entry, on));
    lastCheckIndex = null;
    syncSelectionUi();
  });
  // Column sorting: clicking a header picks its natural direction the first
  // time, toggles asc/desc afterwards, then repaints the loaded list locally.
  document.querySelectorAll("th.sortable").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (sortState.key === key) {
        sortState.dir = sortState.dir === "asc" ? "desc" : "asc";
      } else {
        sortState.key = key;
        sortState.dir = SORT_FIRST_DIR[key] || "asc";
      }
      updateSortHeaders();
      renderRows(rawEntries);
    });
  });
  // Hidden files: flip the preference, remember it, repaint from the raw
  // listing (the filtered view no longer holds the entries it dropped).
  document.getElementById("hidden-toggle").addEventListener("click", () => {
    showHidden = !showHidden;
    try {
      localStorage.setItem(HIDDEN_KEY, showHidden ? "1" : "0");
    } catch (_) {
      /* private mode: the preference then lasts for this tab only */
    }
    setHiddenToggle();
    renderRows(rawEntries);
  });
  // Bulk action bar (shown while anything is selected).
  document.getElementById("bulk-download").addEventListener("click", bulkDownload);
  document.getElementById("bulk-move").addEventListener("click", () => bulkTransfer("move"));
  document.getElementById("bulk-copy").addEventListener("click", () => bulkTransfer("copy"));
  document.getElementById("bulk-share").addEventListener("click", bulkShare);
  document.getElementById("bulk-delete").addEventListener("click", bulkDelete);
  document.getElementById("bulk-restore").addEventListener("click", () => {
    bulkRestore().catch((e) => alert(e.message));
  });
  document.getElementById("bulk-purge").addEventListener("click", () => {
    bulkPurge().catch((e) => alert(e.message));
  });
  document.getElementById("trash-btn").addEventListener("click", () => {
    if (trashView) openHome();
    else loadTrash().catch((e) => alert(e.message));
  });
  document.getElementById("empty-trash-btn").addEventListener("click", () => {
    emptyTrash().catch((e) => alert(e.message));
  });
  document.getElementById("bulk-clear").addEventListener("click", clearSelection);
  fileInput.addEventListener("change", () => {
    uploadFiles(fileInput.files);
    fileInput.value = "";
  });
  folderInput.addEventListener("change", () => {
    uploadFiles(folderInput.files);
    folderInput.value = "";
  });

  // Drag & drop upload.
  dropzone.addEventListener("click", () => fileInput.click());
  ["dragenter", "dragover"].forEach((ev) =>
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    })
  );
  ["dragleave", "drop"].forEach((ev) =>
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
    })
  );
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
    if (e.dataTransfer) {
      uploadDropped(e.dataTransfer).catch((err) => alert(err.message));
    }
  });

  // A language switch repaints everything that was built from the old
  // dictionary: the rows (purge dates, folder labels, enc tooltips), the
  // bulk bar, the storage chip, open dialogs and the editor's counts. No
  // data changes here - only the labels around it.
  document.addEventListener("fxcloud:langchange", () => {
    renderRows(rawEntries);
    if (previewEntry) buildGallery(previewEntry); // arrow labels follow the language
    updateBulkBar();
    renderStorageLabel();
    if (meData) {
      document.getElementById("set-since").textContent = new Date(
        meData.created_at
      ).toLocaleDateString(dateLocale());
      document.getElementById("set-storage").textContent =
        meData.used_bytes != null
          ? t("storage.of", {
              used: fmtBytes(meData.used_bytes),
              quota: fmtBytes(meData.quota_bytes),
            })
          : "";
    }
    if (settingsModal.style.display !== "none") loadPasskeys().catch(() => {});
    if (settingsModal.style.display !== "none") loadSessions().catch(() => {});
    if (adminModal.style.display !== "none") loadAdminUsers().catch(() => {});
    if (shareModal.style.display !== "none" && shareEntries.length === 1) {
      loadShareList().catch(() => {});
    }
    if (editorEntry) updateEditorMeta();
  });

  // ---------- init ----------
  updateSortHeaders();
  setHiddenToggle();
  // PWA: register the service worker that makes the app installable. The
  // guard is the secure-context check (navigator.serviceWorker only exists
  // on https/localhost); failure is swallowed - no install prompt beats a
  // broken page every time, and sw.js changes nothing about traffic anyway.
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
  loadMe()
    .then(() => loadMyGroups())
    .then(() => FXEnc.init(meName))
    .then(() => loadFiles(currentParent))
    .catch((e) => {
      if (e.message !== "unauthorized") alert(e.message);
    });
})();
