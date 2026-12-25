/*
 * fxcloud encryption - main-thread glue (ENCRYPTION.md sections 7 and 12).
 *
 * fxcrypto.js holds the primitives and fxworker.js runs the slow ones; this
 * file is the only place that knows about both *and* about the four key
 * endpoints. It owns:
 *
 *   - the status machine   unsupported -> setup -> locked -> unlocked
 *   - the worker RPC, with a main-thread fallback for engines where a
 *     Worker (or its importScripts) is unavailable;
 *   - the setup / unlock / recovery-key panes;
 *   - the two-phase encrypted upload and decrypt-on-download.
 *
 * Key material lives in `state.session` and nowhere else: no localStorage,
 * no sessionStorage, no cookies, no cached response body (DECISION 7).
 * Two exceptions exist, both documented: the TOFU fingerprint map (5.5)
 * and - while the account's auto-unlock switch is on - the device-unlock
 * blob (5.7). The sign-in handoff below parks the login password for the
 * length of one page load so the tab that just signed in is not asked for
 * it again, and this file deletes it on its first read. Without the
 * switch a reload still puts the tab back to `locked` - each tab proves
 * the passphrase itself.
 */
(function () {
  "use strict";

  function FX() {
    return globalThis.FXCrypto;
  }

  // The dictionary lives in i18n.js, which every page loads before this
  // file. A function declaration, so call sites pass one or two arguments.
  function t(key, params) {
    return globalThis.I18N ? globalThis.I18N.t(key, params) : key;
  }

  // ------------------------------------------------------------------------
  // HTTP - deliberately separate from app.js's `api()` so a failure here
  // still carries a status code the panes can react to.
  // ------------------------------------------------------------------------

  async function http(url, opts) {
    const res = await fetch(url, opts);
    if (res.status === 401) {
      window.location.href = "/login";
      const err = new Error("unauthorized");
      err.status = 401;
      throw err;
    }
    if (!res.ok) {
      let msg = t("err.request_failed", { status: res.status });
      try {
        const body = await res.json();
        if (body && body.code && t("err." + body.code) !== "err." + body.code) {
          msg = t("err." + body.code, {
            used: body.used != null ? String(body.used) : "",
            quota: body.quota != null ? String(body.quota) : "",
          });
        } else if (body && body.error) {
          msg = body.error;
        }
      } catch (_) {
        /* not JSON; keep the status line */
      }
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return res;
  }

  // Note the arity: every call site passes (method, payload) only - a third
  // parameter here silently becomes `undefined`, JSON.stringify turns that
  // into no body at all, and the server answers 400 for an empty JSON
  // request. tests/suite.sh pins call sites against this signature.
  const jsonCall = (method, payload) => ({
    method: method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  // ------------------------------------------------------------------------
  // Worker RPC
  // ------------------------------------------------------------------------

  let worker = null;
  let seq = 0;
  const pending = new Map();

  function startWorker() {
    if (worker !== null) return worker;
    try {
      const w = new Worker("/assets/fxworker.js");
      w.onmessage = (ev) => {
        const msg = ev.data || {};
        const entry = pending.get(msg.id);
        if (!entry) return;
        pending.delete(msg.id);
        if (msg.ok) entry.resolve(msg.result);
        else entry.reject(new Error(msg.error || t("enc.err.worker")));
      };
      w.onerror = (ev) => {
        console.warn(
          "fxcloud: crypto worker stopped, falling back to the page:",
          ev.message || ev
        );
        try {
          w.terminate();
        } catch (_) {
          /* already gone */
        }
        worker = null;
        for (const [, entry] of pending) entry.reject(new Error(t("enc.err.workerStopped")));
        pending.clear();
      };
      worker = w;
    } catch (e) {
      console.warn(
        "fxcloud: no Web Worker available, running crypto on the page:",
        e.message || e
      );
      worker = null;
    }
    return worker;
  }

  /**
   * Run one fxcrypto operation, preferably off the page's thread.
   *
   * The op names and argument lists are exactly fxcrypto's, so the fallback
   * is the same call without the round trip. `transfer` lists buffers that
   * may be moved rather than copied - it is ignored on the fallback path,
   * where the caller still owns its bytes.
   *
   * Resolves to `{ bytes }` in both cases, so callers never branch.
   */
  function heavy(op, args, transfer) {
    const w = worker;
    if (!w) {
      return Promise.resolve()
        .then(() => FX()[op].apply(null, args))
        .then((bytes) => ({ bytes: bytes }));
    }
    return new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve: resolve, reject: reject });
      try {
        w.postMessage({ id: id, op: op, args: args }, transfer || []);
      } catch (e) {
        pending.delete(id);
        reject(e);
      }
    });
  }

  /** Argon2id, routed to the worker: the one step worth moving. */
  function derive(password, salt, params) {
    return heavy("deriveKek", [password, salt, params]).then((r) => r.bytes);
  }

  // ---- device unlock (5.7, phase 4, DECISION 7) ---------------------------
  // localStorage keeps ONE entry per account key row - {deviceKey,
  // wrappedArk} - written only while the account's server-side switch is
  // on and only right after a real unlock. The login password itself is
  // never stored. Honest about the trade: whoever can read this browser
  // profile wholesale gets this account's keys on this device; that is
  // what the switch opts into and what "off" deletes. A prompt happens
  // only when the user switches the badge from Unencrypted to Encrypted -
  // the one passphrase moment (never on load, login or reload).
  const DEVICE_BLOB_KEY = "fxcloud.device_unlock.";

  function deviceBlobId(keys) {
    return DEVICE_BLOB_KEY + keys.user_id;
  }

  /** After every successful unlock: refresh the stored blob while the
   *  switch is on. Best effort - storage that refuses (private mode,
   *  quota) simply means auto-unlock does not engage on the next load. */
  async function maybeStoreDeviceKey() {
    if (!state.autoUnlock || !state.session || !state.keys) return;
    try {
      const blob = await FX().createDeviceBlob(state.session.ark);
      localStorage.setItem(
        deviceBlobId(state.keys),
        JSON.stringify({
          v: 1,
          deviceKey: blob.deviceKey,
          wrappedArk: blob.wrappedArk,
        })
      );
    } catch (_) {
      /* no storage available: fall back to asking */
    }
  }

  /**
   * Auto-unlock from the stored blob. Returns false whenever anything is
   * absent, stale or tampered - and never prompts by itself: a missing
   * or dead blob just leaves the pane as the fallback, so the one prompt
   * that remains is the user's explicit badge switch.
   */
  async function adoptDeviceUnlock() {
    if (!state.keys) return false;
    try {
      const raw = localStorage.getItem(deviceBlobId(state.keys));
      if (!raw) return false;
      const blob = JSON.parse(raw);
      if (!blob || blob.v !== 1 || !blob.deviceKey || !blob.wrappedArk) {
        return false;
      }
      const ark = await FX().openDeviceBlob(blob.deviceKey, blob.wrappedArk);
      state.session = await FX().sessionFromArk(state.keys, ark);
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * The switch: ON keeps a fresh blob while unlocked, OFF deletes what is
   * stored - the next load goes back to memory-only. The current tab
   * keeps its keys either way; the switch only decides whether the NEXT
   * one needs the passphrase.
   */
  async function setAutoUnlock(enabled) {
    state.autoUnlock = !!enabled;
    if (!state.keys) return;
    if (!state.autoUnlock) {
      try {
        localStorage.removeItem(deviceBlobId(state.keys));
      } catch (_) {
        /* nothing stored or no storage: off is off */
      }
      return;
    }
    if (state.session) await maybeStoreDeviceKey();
  }

  // ------------------------------------------------------------------------
  // State
  // ------------------------------------------------------------------------

  const state = {
    status: "unsupported", // unsupported | setup | locked | unlocked
    keys: null, // the stored, wrapped row (GET /api/keys/me)
    session: null, // { ark, rootKey, privateKey, publicKey, ... } - memory only
    fingerprint: null,
    username: null,
    recoveryHex: null, // only between setup and the "saved" pane
    // The account's auto-unlock switch (GET /api/me): when on, a device
    // that holds its device blob opens the key row without the storage
    // passphrase (5.7, phase 4). Server-side flag, local blob (setAutoUnlock).
    autoUnlock: false,
    // Mounts someone shared with me (GET /api/shares/incoming) - rows and
    // sealed blobs, useful while still locked; their envelopes are opened
    // once the private key exists.
    incomingShares: [],
    // Group folder envelopes sealed to me (GET /api/groups/keys, groups.md
    // section 5): same wrapped record shape as a share's, keyed by the
    // folder id, so the chain walk below a group root works exactly like
    // the one below a mount.
    groupKeys: [],
  };

  // Raw keys, memory only like everything else here (DECISION 7):
  //  - shareKeys:  source id -> the record an envelope opened for me
  //  - folderKeys: folder id -> resolved key, so the next read or write
  //                skips the breadcrumb walk it came from
  const shareKeys = new Map();
  const folderKeys = new Map();

  const listeners = [];

  function emit() {
    for (const fn of listeners) {
      try {
        fn(state.status);
      } catch (_) {
        /* a listener must never break the page */
      }
    }
    render();
  }

  // One promise gate: an upload that arrives while everything is locked waits
  // for the user's decision instead of silently writing plaintext.
  let gateResolve = null;

  function settleGate(value) {
    if (!gateResolve) return;
    const resolve = gateResolve;
    gateResolve = null;
    resolve(value);
  }

  /** @returns {Promise<boolean>} - true when the keys are usable right now. */
  function requestKeys() {
    if (state.status === "unlocked") return Promise.resolve(true);
    if (state.status === "unsupported") {
      alert(t("enc.unsupported"));
      return Promise.resolve(false);
    }
    openPane(state.status === "setup" ? "setup" : "unlock");
    return new Promise((resolve) => {
      gateResolve = resolve;
    });
  }

  // ------------------------------------------------------------------------
  // DOM
  // ------------------------------------------------------------------------

  const PANES = ["setup", "saved", "unlock", "recover", "info"];

  function $(id) {
    return document.getElementById(id);
  }

  function openPane(name) {
    for (let i = 0; i < PANES.length; i++) {
      const el = $("enc-pane-" + PANES[i]);
      if (el) el.style.display = PANES[i] === name ? "" : "none";
    }
    setStatus("");
    const m = $("enc-modal");
    if (m) m.style.display = "flex";
    const pane = $("enc-pane-" + name);
    const field = pane && pane.querySelector("input:not([type=checkbox]), textarea");
    if (field) field.focus();
  }

  function closeModal() {
    const m = $("enc-modal");
    if (m) m.style.display = "none";
    state.recoveryHex = null;
    settleGate(false);
  }

  function setStatus(text, isError) {
    const el = $("enc-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "enc-status" + (isError ? " error" : "");
  }

  function render() {
    const badge = $("enc-badge");
    if (!badge) return;
    if (state.status === "unsupported") {
      badge.style.display = "none";
      return;
    }
    badge.style.display = "";
    badge.className = "enc-badge " + state.status;
    if (state.status === "setup") {
      badge.textContent = t("enc.badge.setup");
      badge.title = t("enc.title.setup");
    } else if (state.status === "locked") {
      // The badge answers exactly one question: are new writes encrypted in
      // this tab? "Unencrypted" is the honest answer for a tab whose keys
      // are not loaded - and it is what every reload lands on, since keys
      // live in memory only (DECISION 7).
      badge.textContent = t("enc.badge.locked");
      badge.title = t("enc.title.locked");
    } else {
      badge.textContent = t("enc.badge.unlocked");
      badge.title = t("enc.title.unlocked");
    }
  }

  function setBusy(on) {
    const ids = ["enc-setup-go", "enc-saved-go", "enc-unlock-go", "enc-rcv-go"];
    for (let i = 0; i < ids.length; i++) {
      const el = $(ids[i]);
      if (el) el.disabled = on;
    }
  }

  // ------------------------------------------------------------------------
  // Account lifecycle
  // ------------------------------------------------------------------------

  async function init(username) {
    if (username) state.username = username;
    // Taken first, whatever happens below: the parked secret must not
    // outlive the document it arrived with, so even a failing key fetch or
    // an unsupported browser drops it instead of leaving it behind.
    const parked = takeHandoff();
    if (!window.crypto || !window.crypto.subtle) {
      state.status = "unsupported";
      emit();
      return;
    }
    startWorker();
    wire();
    try {
      const body = await http("/api/keys/me").then((r) => r.json());
      adoptKeys(body.keys, "locked");
      // The auto-unlock switch travels with the account (GET /api/me); a
      // failing fetch defaults to OFF and must never look like "no
      // encryption" - the pane stays the fallback either way.
      try {
        const me = await http("/api/me").then((r) => r.json());
        state.autoUnlock = !!me.auto_unlock;
      } catch (_) {
        state.autoUnlock = false;
      }
      if (state.autoUnlock && (await adoptDeviceUnlock())) {
        state.status = "unlocked";
        await refreshShareKeys();
        emit();
      } else if (state.status !== "unlocked") {
        // Awaited rather than fired: app.js draws the folder as soon as init()
        // resolves, so a listing rendered before this finished would show every
        // encrypted row still locked.
        await adoptHandoff(parked);
      }
    } catch (e) {
      // 404 = no key row yet. Anything else (offline, 5xx) also lands here:
      // showing "setup" is the honest default, and a genuine key row will
      // refuse a second, different setup with 409 - which runSetup reports.
      void e;
      state.status = "setup";
      state.keys = null;
      emit();
    }
  }

  function adoptKeys(keys, nextStatus) {
    state.keys = keys;
    state.fingerprint = keys ? keys.fingerprint : null;
    state.status = nextStatus;
    emit();
  }

  // ------------------------------------------------------------------------
  // The sign-in handoff
  //
  // Signing in and opening the app are two page loads, so the string the user
  // typed does not survive the redirect by itself. login.js parks it in
  // sessionStorage only for accounts whose key row is wrapped under the login
  // password; everything here is about taking it exactly once.
  // ------------------------------------------------------------------------

  const HANDOFF_KEY = "fxcloud.handoff";
  // Longer than any redirect, shorter than "back to this tab tomorrow": a
  // value this old is a restored tab rather than a sign-in, and it must not
  // open anything.
  const HANDOFF_TTL_MS = 60000;

  /**
   * Take the parked password and drop it in the same tick.
   *
   * Read and remove are adjacent on purpose: a reload during the derivation
   * below has to find nothing, so the secret exists in storage only between
   * the sign-in redirect and this call - one page load, which is the
   * DECISION 7 lifetime with the handoff spliced into it.
   *
   * @returns {string|null} the password to try, or null for "ask instead".
   */
  function takeHandoff() {
    let raw = null;
    try {
      raw = sessionStorage.getItem(HANDOFF_KEY);
      sessionStorage.removeItem(HANDOFF_KEY);
    } catch (_) {
      return null; // storage unavailable: the pane asks, as it always did
    }
    if (!raw) return null;
    try {
      const parked = JSON.parse(raw);
      if (!parked || typeof parked.password !== "string" || !parked.password) return null;
      if (typeof parked.at !== "number") return null;
      if (Date.now() - parked.at > HANDOFF_TTL_MS) return null;
      return parked.password;
    } catch (_) {
      return null;
    }
  }

  /**
   * Unlock this tab without a prompt when sign-in already carried the secret.
   *
   * `pass` is what init() took from the parking spot; here it either opens
   * this row or is dropped. Every way that fails is a normal state rather
   * than an error: nothing was carried (a second tab, a reload, a separate
   * passphrase), the row says "separate" so the login password is not this
   * tab's to try, or the string does not open the stored ARK. The tab then
   * stays `locked` and the pane is the fallback - which is also the path a
   * stale or tampered handoff takes.
   *
   * @returns {Promise<boolean>} true when the tab is unlocked now.
   */
  async function adoptHandoff(pass) {
    if (!pass || !state.keys) return false;
    try {
      const params = state.keys.kdf_params || {};
      if (params.secret === "separate") return false;
      const badge = $("enc-badge");
      if (badge) badge.textContent = t("enc.badge.unlocking");
      state.session = await FX().unlockAccount(state.keys, pass, derive);
      state.status = "unlocked";
      // Envelopes can be opened now - awaited, so a listing drawn right
      // after this resolves already knows which mounts it can open.
      await refreshShareKeys();
      emit();
      // Signing in is a real unlock: with the switch on, this device is
      // good for every following load without the passphrase.
      await maybeStoreDeviceKey();
      return true;
    } catch (_) {
      state.session = null;
      emit(); // renders the padlock again from the unchanged status
      return false;
    }
  }

  /**
   * Prove that the typed secret really is the account's login password.
   *
   * The client has no way to know that string, and a typo in the default
   * would not surface until a later tab tried to unlock - by then the only
   * way back in is the recovery key. So the one time the default is chosen,
   * the string is checked against the account first.
   *
   * Deliberately not `http()`: a wrong password answers 401 and `http()`
   * treats every 401 as a dead session, redirecting to /login - which would
   * throw the user out of this dialog over a mere typo. Here a 401 is the
   * verdict, not a session failure.
   */
  async function verifyLogin(password) {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: state.username, password: password }),
    });
    if (res.ok) return true;
    if (res.status === 401) return false;
    let msg = t("enc.checkLoginFail", { status: res.status });
    try {
      const b = await res.json();
      if (b && b.code && t("err." + b.code) !== "err." + b.code) {
        msg = t("err." + b.code, {
          used: b.used != null ? String(b.used) : "",
          quota: b.quota != null ? String(b.quota) : "",
        });
      } else if (b && b.error) {
        msg = b.error;
      }
    } catch (_) {
      /* not JSON; keep the status line */
    }
    throw new Error(msg);
  }

  async function runSetup() {
    const reuseLogin = $("enc-use-login").checked;
    const pass = $("enc-setup-pass").value;
    const pass2 = $("enc-setup-pass2").value;
    if (!pass)
      return setStatus(
        reuseLogin ? t("enc.enterLogin") : t("enc.choosePass"),
        true
      );
    if (!reuseLogin && pass !== pass2)
      return setStatus(t("enc.mismatch"), true);

    setBusy(true);
    try {
      if (reuseLogin) {
        setStatus(t("enc.checking"));
        if (!(await verifyLogin(pass))) {
          setStatus(t("enc.wrongLogin"), true);
          return;
        }
      }

      setStatus(t("enc.deriving"));
      const account = await FX().generateAccount(pass, derive);
      // DECISION 3's default only pays off if the next tab can tell which
      // secret the row is wrapped under: sign-in carries the login password
      // across the page load and never a separate one. kdf_params is opaque
      // to the server (ENCRYPTION.md 5.4), so the marker rides inside it and
      // needs no schema change - and "login" is claimed only after the check
      // above, where the server agreed this string is the login password.
      account.payload.kdf_params = Object.assign({}, account.payload.kdf_params, {
        secret: reuseLogin ? "login" : "separate",
      });
      let body;
      try {
        body = await http("/api/keys/setup", jsonCall("POST", account.payload)).then((r) =>
          r.json()
        );
      } catch (e) {
        if (e.status === 409) {
          // A key row already exists with different material (an earlier
          // tab, or the transient failure that put us in `setup`). Never
          // overwrite it: adopt what is stored and unlock against that.
          const existing = await http("/api/keys/me").then((r) => r.json());
          state.session = null;
          adoptKeys(existing.keys, "locked");
          setStatus(t("enc.exists"), true);
          return;
        }
        throw e;
      }
      state.session = account.session;
      state.recoveryHex = account.recoveryHex;
      $("enc-saved-key").textContent = groupRecovery(account.recoveryHex);
      $("enc-saved-ack").checked = false;
      adoptKeys(body.keys, "unlocked");
      // A brand-new account has no envelopes yet - a share sealed to this
      // key row cannot exist before it does - but taking the same step on
      // every path into `unlocked` keeps the invariant unguessable-simple.
      await refreshShareKeys();
      openPane("saved");
    } catch (e) {
      setStatus(e.message, true);
    } finally {
      setBusy(false);
    }
  }

  /**
   * The one moment the recovery key exists in the clear. The pane cannot be
   * left without an explicit "I saved it" - the risk acknowledgement that
   * makes losing *both* the passphrase and this key the user's choice rather
   * than our surprise.
   */
  function finishSetup() {
    state.recoveryHex = null;
    $("enc-saved-key").textContent = "";
    const m = $("enc-modal");
    if (m) m.style.display = "none";
    settleGate(true);
  }

  function downloadRecoveryKey() {
    if (!state.recoveryHex) return;
    const text = FX().recoveryFile(state.username || "account", state.recoveryHex);
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "fxcloud-recovery-key.txt";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    $("enc-saved-ack").checked = true;
    armSaved();
  }

  function groupRecovery(hex) {
    const out = [];
    for (let i = 0; i < hex.length; i += 16) out.push(hex.slice(i, i + 16));
    return out.join("\n");
  }

  function armSaved() {
    const go = $("enc-saved-go");
    if (go) go.disabled = !$("enc-saved-ack").checked;
  }

  async function runUnlock() {
    const pass = $("enc-unlock-pass").value;
    if (!pass) return setStatus(t("enc.enterPass"), true);
    setStatus(t("enc.deriving"));
    setBusy(true);
    try {
      state.session = await FX().unlockAccount(state.keys, pass, derive);
      state.status = "unlocked";
      $("enc-unlock-pass").value = "";
      await refreshShareKeys();
      emit();
      // The switch decides whether this unlock lasts past the tab.
      await maybeStoreDeviceKey();
      closeModal();
      settleGate(true);
    } catch (e) {
      setStatus(e.message, true);
      $("enc-unlock-pass").select();
    } finally {
      setBusy(false);
    }
  }

  async function runRecover() {
    const raw = $("enc-rcv-key").value;
    const pass = $("enc-rcv-pass").value;
    const pass2 = $("enc-rcv-pass2").value;
    if (!raw.trim()) return setStatus(t("enc.pasteRcv"), true);
    if (!pass) return setStatus(t("enc.chooseNew"), true);
    if (pass !== pass2) return setStatus(t("enc.mismatch"), true);

    let recovery;
    try {
      recovery = FX().fromHex(raw);
    } catch (e) {
      return setStatus(e.message, true);
    }
    if (recovery.length !== 32) return setStatus(t("enc.rcvLen"), true);

    setStatus(t("enc.openRoot"));
    setBusy(true);
    try {
      // Recovery opens the ARK directly; the private key and the root key
      // hang off it, so a recovered session is a full session rather than a
      // read-only peek (ENCRYPTION.md 5.7).
      const session = await FX().openWithRecovery(state.keys, recovery);
      setStatus(t("enc.rewrapping"));
      const rewrap = await FX().rewrapAccount(session.ark, pass, derive);
      // The secret just changed, so any earlier marker is void. Claim "login"
      // only when the server agrees this string is the login password - the
      // rule setup follows - and "separate" on any doubt, which costs nothing
      // but the prompt the pane gives anyway.
      let matchesLogin = false;
      try {
        matchesLogin = await verifyLogin(pass);
      } catch (_) {
        matchesLogin = false;
      }
      rewrap.kdf_params = Object.assign({}, rewrap.kdf_params, {
        secret: matchesLogin ? "login" : "separate",
      });
      await http("/api/keys/me", jsonCall("PUT", rewrap));
      const merged = Object.assign({}, state.keys, rewrap);
      state.session = session;
      $("enc-rcv-key").value = "";
      $("enc-rcv-pass").value = "";
      $("enc-rcv-pass2").value = "";
      adoptKeys(merged, "unlocked");
      await refreshShareKeys();
      closeModal();
      settleGate(true);
    } catch (e) {
      setStatus(e.message, true);
    } finally {
      setBusy(false);
    }
  }

  function lockNow() {
    // Drop every reference; the GC reclaims the bytes. DECISION 7 - per tab,
    // memory only, until the user asks for it again. The resolved keys go
    // with the session: they are only worth anything *with* it, and a later
    // unlock rebuilds both maps from the rows and envelopes anyway.
    state.session = null;
    shareKeys.clear();
    folderKeys.clear();
    state.status = state.keys ? "locked" : "setup";
    emit();
    const m = $("enc-modal");
    if (m) m.style.display = "none";
    settleGate(false);
  }

  // ------------------------------------------------------------------------
  // The key hierarchy (5.2): every child record is wrapped with its parent's
  //
  // Top of the tree sits my root key for my own rows, and for a mount I was
  // given the key its envelope opened (5.5). The breadcrumb is the trail a
  // read walks to connect the two: it is one request the app makes anyway,
  // it ends at the entry itself, and it carries every crumb's `enc_key` - so
  // one round trip brings the whole chain, and the last unwrap is the row's
  // own record.
  // ------------------------------------------------------------------------

  async function loadIncomingShares() {
    try {
      const body = await http("/api/shares/incoming").then((r) => r.json());
      state.incomingShares = body.shares || [];
    } catch (_) {
      // No list, no envelopes: the mounts still appear in the listing and
      // open as plaintext; a read that needs one reports the usual message.
      state.incomingShares = [];
    }
    try {
      state.groupKeys = await http("/api/groups/keys").then((r) => r.json());
    } catch (_) {
      // Same position as the shares above: group folders still list, they
      // just do not open encrypted; a read reports the usual message.
      state.groupKeys = [];
    }
  }

  /**
   * Open every envelope sealed to me (5.5). Needs the private key, so this
   * runs on each path into `unlocked`. One envelope that fails to open is
   * skipped, not fatal: a single stale blob must not take the rest of the
   * mounts down with it, and the read that eventually hits it reports the
   * standard "could not unwrap this key" - which is what it is.
   */
  async function openIncomingShares() {
    shareKeys.clear();
    if (!state.session || !state.session.privateKey) return;
    for (const share of state.incomingShares) {
      if (!share.envelope) continue; // plaintext share: nothing was sealed
      try {
        const aad = FX().shareEnvelopeAad(share.file_id, state.username);
        shareKeys.set(share.file_id, await FX().eciesOpen(state.session.privateKey, share.envelope, aad));
      } catch (_) {
        /* sealed for another key, or altered: the read reports it */
      }
    }
    // Group folder envelopes (groups.md section 5): sealed by the group's
    // manager with the same record shape and AAD as a share's envelope, so
    // they open into the same map and resolveFileKey treats a group root
    // exactly like a mount. A stale one is skipped, never fatal.
    for (const gk of state.groupKeys) {
      if (!gk.envelope) continue;
      try {
        const aad = FX().shareEnvelopeAad(gk.file_id, state.username);
        shareKeys.set(gk.file_id, await FX().eciesOpen(state.session.privateKey, gk.envelope, aad));
      } catch (_) {
        /* sealed for another key, or altered: the read reports it */
      }
    }
  }

  /** Called on every unlock: fresh mounts, freshly opened envelopes. */
  async function refreshShareKeys() {
    await loadIncomingShares();
    await openIncomingShares();
  }

  /**
   * The raw key behind an entry, resolved where the row stands *now*.
   *
   * Start at the top of the trail - my root key, or the mount's envelope
   * (the mount's own stored record belongs to the owner's chain, not mine,
   * so it is skipped) - then unwrap down one crumb per level, the entry's
   * own record last. A record that predates this hierarchy (wrapped
   * straight to the root key, 5.4) still opens through the fallback; a
   * grantee hitting one has no fallback to hit, because they never held
   * that root key.
   */
  async function resolveFileKey(entry) {
    if (!state.session) throw new Error(t("enc.err.open"));
    const cached = folderKeys.get(entry.id);
    if (cached) return cached;
    const trail = await http("/api/files/breadcrumb?id=" + entry.id).then((r) => r.json());
    const crumbs = (trail.breadcrumbs || []).filter((c) => c.id != null);
    let key;
    let start;
    if (crumbs.length > 0 && shareKeys.has(crumbs[0].id)) {
      key = shareKeys.get(crumbs[0].id);
      start = 1;
    } else {
      key = state.session.rootKey;
      start = 0;
    }
    for (let i = start; i < crumbs.length; i++) {
      if (!crumbs[i].enc_key) {
        key = null; // the chain stops here; the fallback decides
        break;
      }
      try {
        key = await FX().unwrapChildKey(key, crumbs[i].id, crumbs[i].enc_key);
      } catch (_) {
        key = null;
        break;
      }
    }
    if (key) {
      folderKeys.set(entry.id, key);
      return key;
    }
    // Legacy flat record (5.4): wrapped straight to my root key. Only my own
    // tree can hold one, and only a tab that holds the root key opens it.
    if (state.session && entry.enc_key) {
      const legacy = await FX()
        .unwrapChildKey(state.session.rootKey, entry.id, entry.enc_key)
        .catch(() => null);
      if (legacy) return legacy;
    }
    throw new Error(t("enc.err.unwrapped"));
  }

  /**
   * The raw key behind a row's record *as of a given parent*. A move leaves
   * the record wrapped for where the row came from until the re-binding
   * lands, and the trail only ever shows where the row now is - so the
   * caller that knows both says which parent to believe.
   */
  async function resolveRecordUnder(entry, parentId) {
    if (!entry.enc_key) throw new Error(t("enc.err.unkeyed"));
    // A mount's own record came from its envelope, wherever the row stands.
    if (shareKeys.has(entry.id)) return shareKeys.get(entry.id);
    // At a top level the trail tells the truth (own root), so the ordinary
    // resolution is the right one.
    if (parentId == null) return await resolveFileKey(entry);
    return await FX().unwrapChildKey(await chainKey(parentId), entry.id, entry.enc_key);
  }

  /** A folder's key as it stands: resolve, never create. */
  async function chainKey(folderId) {
    const cached = folderKeys.get(folderId);
    if (cached) return cached;
    const info = await http("/api/files/info?id=" + folderId).then((r) => r.json());
    return await resolveFileKey(info.entry);
  }

  /**
   * The key a *new* record under `parentId` gets wrapped with - creating the
   * folder's own record if it has none yet (5.5: folders start unkeyed and
   * are keyed on the first encrypted write below them, stored through
   * `PUT /api/files/key`). Recursive, so a folder born in a plaintext tree
   * gains its whole chain on demand, and a folder inside a shared mount is
   * keyed from the envelope key I hold for that mount.
   */
  async function ensureChainKey(parentId) {
    if (parentId == null) return state.session.rootKey;
    const cached = folderKeys.get(parentId);
    if (cached) return cached;
    const info = await http("/api/files/info?id=" + parentId).then((r) => r.json());
    const folder = info.entry;
    if (!folder || !folder.is_dir) throw new Error(t("enc.err.notFolder"));
    if (folder.enc_key) return await resolveFileKey(folder);
    // No record yet. Wrap the new one under its *parent's* key first, so the
    // chain above stays walkable for whoever opens below this folder later.
    const parentKey = await ensureChainKey(folder.parent_id);
    const folderKey = FX().randomBytes(32);
    const wrapped = await FX().wrapChildKey(parentKey, folder.id, folderKey);
    await http("/api/files/key", jsonCall("PUT", { id: folder.id, key: wrapped }));
    folderKeys.set(folder.id, folderKey);
    return folderKey;
  }

  /**
   * Store `entry`'s record wrapped under `parentId`'s key, keeping the raw
   * key itself untouched (5.4/5.5): what a grantee was sealed stays valid
   * across a re-bind, and what the owner holds keeps opening. `resolve`
   * supplies the raw key, because *where the record stands right now*
   * decides how it unwraps - a row about to move still unwraps under its
   * old parent, a row being prepared for a share unwraps through the trail.
   */
  async function bindRecordTo(entry, parentId, resolve) {
    const raw = await resolve();
    const parentKey = await ensureChainKey(parentId);
    const wrapped = await FX().wrapChildKey(parentKey, entry.id, raw);
    return await http("/api/files/key", jsonCall("PUT", { id: entry.id, key: wrapped })).then(
      (r) => r.json()
    );
  }

  /**
   * Re-bind a moved row's record to its destination (app.js calls this after
   * the move went through, with the folder the selection came from). The raw
   * key never changes, so envelopes stay sealed to the right value and only
   * the wrapper moves. Moving an encrypted row is a keyed operation in the
   * same sense opening one is: without keys there is nothing to re-bind.
   */
  async function rewrapForParent(entry, oldParentId, newParentId) {
    if (!entry.enc_key) return entry; // plaintext move: no record to re-bind
    const openRecord = async () => {
      try {
        return await resolveRecordUnder(entry, oldParentId);
      } catch (first) {
        // A previous re-bind half-landed: the record already names the
        // destination while the row still sits at its origin (or the other
        // way round after an undone move). The raw key is the same either
        // way, so accept whichever record opens rather than refusing to
        // touch a row this dialog itself got halfway into that state.
        try {
          return await resolveRecordUnder(entry, newParentId);
        } catch (_) {
          throw first;
        }
      }
    };
    const saved = await bindRecordTo(entry, newParentId, openRecord);
    return (saved && saved.entry) || entry;
  }

  /**
   * Key the subtree under `folderId` for a share (5.5): every encrypted
   * file's record re-bound to its parent folder's key, so a grantee walking
   * down from the mount unwraps each row with a record they were given
   * rather than with a root key they never had.
   *
   * Folders with nothing encrypted below them are left alone: they hold no
   * record, plaintext rows need none, and the folder gains its record on
   * the first encrypted write below it - which the grantee can do themselves
   * inside a shared subtree, because they hold every key in it.
   */
  async function keySubtree(folderId) {
    const list = await http("/api/files?parent=" + folderId).then((r) => r.json());
    for (const row of list.entries || []) {
      if (row.is_dir) {
        await keySubtree(row.id);
        continue;
      }
      if (row.enc_version === 0 || !row.enc_key) continue; // plaintext row
      // The record as it stands was wrapped where the file was born - the
      // root key for anything from before the hierarchy existed. Re-bind it
      // to the parent folder's key, which is what the mount's envelope
      // eventually leads a grantee to.
      await bindRecordTo(row, folderId, () => resolveFileKey(row));
    }
  }

  /**
   * Seal this source's key record to `grantee` (5.5) - the envelope half of
   * a share, and the only part the server ever sees of it.
   *
   * A folder's subtree is keyed first, so what the grantee unwraps at the
   * mount reaches every encrypted row below it - and keeps reaching new
   * ones, because every later encrypted write under that mount wraps to the
   * same folder key (5.5: "adding a file to an already shared folder"
   * costs exactly one wrap and knows nothing about who the grantees are).
   *
   * Returns null when there is nothing to seal: plaintext sources need no
   * exchange, and saying so keeps plaintext shares exactly as they were.
   */
  async function shareEnvelope(entry, granteeUsername, recipientPublicB64) {
    let raw;
    if (entry.is_dir) {
      await ensureChainKey(entry.id);
      await keySubtree(entry.id);
      raw = await resolveFileKey(entry);
    } else if (entry.enc_key) {
      raw = await resolveFileKey(entry);
    } else {
      return null;
    }
    const aad = FX().shareEnvelopeAad(entry.id, granteeUsername);
    return FX().eciesSeal(FX().b64decode(recipientPublicB64), raw, aad);
  }

  // ------------------------------------------------------------------------
  // Encrypted transfer
  // ------------------------------------------------------------------------

  /**
   * Two-phase encrypted upload (ENCRYPTION.md 7): create the row first, so
   * the ciphertext and its wrapped key can both be bound to an id that
   * already exists, then fill it.
   *
   * `POST /api/files/file` also fails fast on a duplicate name, before a
   * single byte of a possibly large file has been read or encrypted.
   */
  async function encryptUpload(file, parentId, fileName) {
    if (!(await requestKeys())) throw new Error(t("enc.err.uploadCancelled"));

    // The capture date the server can no longer read (it is about to be
    // encrypted): read it from the plaintext here and hand it along, or
    // the timeline would group this photo under its upload day forever.
    const taken = await captureDateFromBlob(file);

    // Names at rest (N3): two-phase under a flag - the AAD needs the row
    // id, so the row is reserved under a random temp and renamed to the
    // id-bound blob before anything is written into it.
    const temp = await newRowName(parentId);
    const created = await http(
      "/api/files/file",
      jsonCall("POST", {
        parent_id: parentId,
        name: temp || fileName,
        taken_at: taken || undefined,
      })
    ).then((r) => r.json());
    const id = created.entry.id;
    if (temp) {
      const wrapped = await wrappedNameFor(parentId, id, fileName);
      await http("/api/files/rename", jsonCall("POST", { id: id, name: wrapped }));
      created.entry.name = fileName;
    }

    try {
      const plain = new Uint8Array(await file.arrayBuffer());
      const fileKey = FX().randomBytes(32);
      // Wrapped under the *destination folder's* key and bound to this row
      // (5.2/5.4): the folder gains its record on the spot if it has none
      // yet, so the chain from my root - or from a share mount - down to
      // this file stays walkable for everyone who may open it later. The row
      // is ours by construction (create_file always mints under the
      // uploader's id), so nobody else has to be consulted.
      const parentKey = await ensureChainKey(parentId);
      const wrappedKey = await FX().wrapChildKey(parentKey, id, fileKey);
      const out = await heavy("encryptBytes", [id, fileKey, plain], [plain.buffer]);
      const saved = await http(
        "/api/files/content?id=" + id + "&enc=1&key=" + encodeURIComponent(wrappedKey),
        {
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream" },
          body: out.bytes,
        }
      ).then((r) => r.json());
      // The row holds ciphertext and its wrapped key now. Hand back the
      // server's fresh copy rather than the row as it looked before the
      // write: the caller's own object has no `enc_key` and an
      // `enc_version` of 0, so downloading straight after an upload would
      // try to unwrap a key the row does not carry.
      return (saved && saved.entry) || created.entry;
    } catch (e) {
      await discardRow(id);
      throw e;
    }
  }

  /** Best-effort removal of a half-made row (delete, then purge the trash). */
  async function discardRow(id) {
    try {
      await http("/api/files/batch/delete", jsonCall("POST", { ids: [id] }));
    } catch (_) {
      return;
    }
    try {
      await http("/api/files/trash/purge", jsonCall("POST", { id: id }));
    } catch (_) {
      /* already gone */
    }
  }

  /** Fetch, decrypt and save - the only way an encrypted row leaves fxcloud. */
  /**
   * Phase 4 migration (ENCRYPTION.md 12): encrypt every plaintext row
   * below `parentId` (null = the whole tree) and drop the version history
   * each migrated save would otherwise pin - the plaintext history is
   * exactly what the encryption removes.
   *
   * Resumable by construction: an already encrypted row is counted, never
   * touched, so a cancelled or quota-paused run continues where it
   * stopped. Per-row failures are collected, not fatal.
   *
   * `opts.onProgress({ i, n, name })` fires before each row,
   * `opts.cancelled()` is polled between rows. Resolves to
   * `{ scanned, encrypted, already, failed, paused, cancelled }`, where
   * `paused` carries the localized quota message (507) that stopped it.
   */
  async function migrateTree(parentId, opts) {
    if (!(await requestKeys())) {
      throw new Error(t("enc.migrate.cancelled"));
    }
    const onProgress = opts && opts.onProgress || function () {};
    const cancelled = opts && opts.cancelled || function () {
      return false;
    };

    // Pass 1: walk the tree, remember the plaintext rows and count what
    // is already encrypted on the way.
    const queue = [parentId];
    const files = [];
    let already = 0;
    while (queue.length > 0) {
      if (cancelled()) {
        return {
          scanned: 0,
          encrypted: 0,
          already: already,
          failed: [],
          paused: null,
          cancelled: true,
        };
      }
      const folder = queue.shift();
      const list = await http(
        folder == null ? "/api/files" : "/api/files?parent=" + folder
      ).then((r) => r.json());
      for (const e of list.entries || []) {
        if (e.is_dir) {
          queue.push(e.id);
        } else if (e.enc_version > 0) {
          already++;
        } else {
          files.push({ entry: e, parent: folder });
        }
      }
    }

    // Pass 2: one row at a time - take the plaintext the server still
    // holds, mint and wrap its key under the folder chain, encrypt in the
    // worker, promote the row with history=drop.
    let encrypted = 0;
    const failed = [];
    for (let idx = 0; idx < files.length; idx++) {
      if (cancelled()) {
        return {
          scanned: idx,
          encrypted: encrypted,
          already: already,
          failed: failed,
          paused: null,
          cancelled: true,
        };
      }
      const row = files[idx];
      const entry = row.entry;
      onProgress({ i: idx + 1, n: files.length, name: entry.name });
      try {
        const res = await http("/api/files/download?id=" + entry.id);
        const plain = new Uint8Array(await res.arrayBuffer());
        const fileKey = FX().randomBytes(32);
        const parentKey = await ensureChainKey(row.parent);
        const wrappedKey = await FX().wrapChildKey(parentKey, entry.id, fileKey);
        const out = await heavy(
          "encryptBytes",
          [entry.id, fileKey, plain],
          [plain.buffer]
        );
        await http(
          "/api/files/content?id=" +
            entry.id +
            "&enc=1&key=" +
            encodeURIComponent(wrappedKey) +
            "&history=drop",
          {
            method: "PUT",
            headers: { "Content-Type": "application/octet-stream" },
            body: out.bytes,
          }
        );
        encrypted++;
      } catch (err) {
        if (err && err.status === 507) {
          // The quota gate answered: stop here, the rest continues later.
          return {
            scanned: idx,
            encrypted: encrypted,
            already: already,
            failed: failed,
            paused: err.message,
            cancelled: false,
          };
        }
        failed.push(entry.name);
      }
    }
    return {
      scanned: files.length,
      encrypted: encrypted,
      already: already,
      failed: failed,
      paused: null,
      cancelled: false,
    };
  }

  /**
   * Re-seal every share row of `sourceId` to `key` - one round trip per
   * *remaining* grantee (5.6): a revoked row is gone and is never
   * re-sealed, and a grantee without a published key gets no envelope
   * (5.5: no grantee key, no envelope - they land in `failed`). Shared
   * by the subtree re-key and the single-file rotation.
   *
   * Returns how many envelopes were replaced; failures append usernames
   * to `failed`. `pubCache` memoises the key lookup per username.
   */
  async function resealOutgoing(sourceId, key, failed, pubCache) {
    let grantees = 0;
    let rows = [];
    try {
      rows = (await http("/api/shares/outgoing?file_id=" + sourceId).then((r) => r.json()))
        .shares || [];
    } catch (err) {
      return grantees;
    }
    for (const row of rows) {
      try {
        let pub = pubCache.get(row.username);
        if (pub === undefined) {
          const kres = await http("/api/keys/" + encodeURIComponent(row.username)).then((r) =>
            r.json()
          );
          pub = (kres.key && kres.key.public_key) || null;
          pubCache.set(row.username, pub);
        }
        if (!pub) {
          failed.push(row.username);
          continue;
        }
        const aad = FX().shareEnvelopeAad(sourceId, row.username);
        const env = await FX().eciesSeal(FX().b64decode(pub), key, aad);
        await http("/api/shares/" + row.id, jsonCall("PUT", { envelope: env }));
        grantees++;
      } catch (err) {
        failed.push(row.username);
      }
    }
    return grantees;
  }

  /**
   * Re-key a folder subtree (ENCRYPTION.md 5.6, DECISION 4): every
   * encrypted folder below `folderId` (it included) gets a fresh key,
   * each child record is re-wrapped under its parent's NEW key, and each
   * rotated folder's share envelopes are re-sealed to the new key for the
   * grantees that are still there - a revoked one has no row left to
   * re-seal, which is the whole point. File keys never change: their
   * bytes stay where they are (DECISION 5), so what a former grantee
   * already saved keeps opening, while the old folder key opens nothing
   * new.
   *
   * Two passes like migrateTree: collect the keyed folders first (a
   * stable progress total, and a cancel before the first write leaves the
   * tree untouched), then one folder per step. A step rotates its own
   * record, re-wraps every child record under the new key - directory
   * children keep their value until their own step turns it - and
   * re-seals this folder's envelopes. Cancel is honoured only between
   * steps, so every completed folder is consistent; a PUT that fails
   * mid-step lands in `failed` and leaves that one child on its old
   * wrapper (the same per-row exposure the migration has).
   *
   * opts: { onProgress({i,n,name}), cancelled() } like migrateTree.
   * Returns { folders, grantees, failed: [], skipped, cancelled }.
   */
  async function rekeyTree(folderId, opts) {
    if (!(await requestKeys())) throw new Error(t("enc.migrate.cancelled"));
    const onProgress = opts && opts.onProgress || function () {};
    const cancelled = opts && opts.cancelled || function () {
      return false;
    };
    const res = { folders: 0, grantees: 0, failed: [], skipped: false, cancelled: false };
    const pubCache = new Map();

    const info = await http("/api/files/info?id=" + folderId).then((r) => r.json());
    const root = info.entry;
    if (!root || !root.is_dir) throw new Error(t("enc.err.notFolder"));
    if (!root.enc_key) {
      res.skipped = true;
      return res;
    }

    // Pass 1: the keyed folders of the subtree, breadth-first. Nothing is
    // written yet, so a cancel here costs nothing.
    const folders = [root];
    for (let qi = 0; qi < folders.length; qi++) {
      if (cancelled()) {
        res.cancelled = true;
        return res;
      }
      const list = await http("/api/files?parent=" + folders[qi].id).then((r) => r.json());
      for (const e of list.entries || []) {
        if (e.is_dir && e.enc_key) folders.push(e);
      }
    }

    // The walk root's record lives above the subtree: its parent key
    // never changes, only the value it wraps.
    const rootOld = await resolveFileKey(root);
    const rootParentKey =
      root.parent_id == null ? state.session.rootKey : await chainKey(root.parent_id);
    // id -> { old, new, parentNew }: seeded for the root, filled in by
    // each parent step as it unwraps its children.
    const keys = new Map();
    keys.set(root.id, { old: rootOld, new: null, parentNew: rootParentKey });

    for (let i = 0; i < folders.length; i++) {
      if (cancelled()) {
        res.cancelled = true;
        return res;
      }
      const f = folders[i];
      const k = keys.get(f.id);
      // A folder whose parent failed is unreachable under the new chain;
      // skipping it keeps the tree exactly as consistent as the failure
      // already left it.
      if (!k) continue;
      onProgress({ i: i + 1, n: folders.length, name: f.name });

      // (a) Rotate this folder's own record. If this PUT fails the folder
      // stays as it was - children still wrap under the old key - so
      // skipping it is the consistent choice, not a partial state.
      k.new = FX().randomBytes(32);
      try {
        const wrapped = await FX().wrapChildKey(k.parentNew, f.id, k.new);
        await http("/api/files/key", jsonCall("PUT", { id: f.id, key: wrapped }));
        folderKeys.set(f.id, k.new);
      } catch (err) {
        res.failed.push(f.name);
        continue;
      }

      // (b) Every child record moves under the new key; a directory
      // child keeps its value here and rotates it in its own step, so
      // the chain stays open at every step boundary.
      let children = [];
      try {
        children = (await http("/api/files?parent=" + f.id).then((r) => r.json())).entries || [];
      } catch (err) {
        res.failed.push(f.name);
        continue;
      }
      for (const c of children) {
        if (!c.enc_key) continue; // plaintext row: no record to move
        let raw = null;
        try {
          raw = await FX().unwrapChildKey(k.old, c.id, c.enc_key);
        } catch (_) {
          // Legacy flat record (5.4): wrapped straight to my root key.
          try {
            raw = await FX().unwrapChildKey(state.session.rootKey, c.id, c.enc_key);
          } catch (_) {
            res.failed.push(c.name);
            continue;
          }
        }
        try {
          const wrapped = await FX().wrapChildKey(k.new, c.id, raw);
          await http("/api/files/key", jsonCall("PUT", { id: c.id, key: wrapped }));
          if (c.is_dir) keys.set(c.id, { old: raw, new: null, parentNew: k.new });
        } catch (err) {
          res.failed.push(c.name);
        }
      }

      // (c) Re-seal this folder's envelopes to the new key - one round
      // trip per *remaining* grantee (5.6): the revoked row is already
      // gone, so it is never re-sealed.
      res.grantees += await resealOutgoing(f.id, k.new, res.failed, pubCache);
      res.folders++;
    }
    return res;
  }

  /**
   * Rotate one file's key - DECISION 5's explicit action (a save never
   * rotates, the owner does, on purpose): download the container,
   * decrypt it under the current key, encrypt it under a fresh one and
   * promote row + content in a single PUT with `history=drop`.
   *
   * The history goes with it on purpose, not as a side effect: a version
   * carries no key of its own (versioning.md E2 - one file key lives
   * across all versions), so every old version was written under the old
   * key and could never open again. The confirmation before this call
   * says exactly that. The file's share envelopes are re-sealed to the
   * new key afterwards - the grantee's envelope is why a rotation is not
   * a local affair.
   *
   * Cancel is honoured before the PUT, so a cancelled run changes
   * nothing. Returns { rotated, grantees, failed, cancelled }.
   */
  async function rotateFileKey(entry, opts) {
    if (!(await requestKeys())) throw new Error(t("enc.migrate.cancelled"));
    const cancelled = opts && opts.cancelled || function () {
      return false;
    };
    const res = { rotated: 0, grantees: 0, failed: [], cancelled: false };
    const pubCache = new Map();

    const oldKey = await resolveFileKey(entry);
    const body = new Uint8Array(
      await (await http("/api/files/download?id=" + entry.id)).arrayBuffer()
    );
    const plain = await heavy("decryptBytes", [entry.id, oldKey, body], [body.buffer]);
    const newKey = FX().randomBytes(32);
    const out = await heavy("encryptBytes", [entry.id, newKey, plain.bytes], [plain.bytes.buffer]);
    if (cancelled()) {
      res.cancelled = true;
      return res;
    }
    const parentKey = await ensureChainKey(entry.parent_id);
    const wrapped = await FX().wrapChildKey(parentKey, entry.id, newKey);
    await http(
      "/api/files/content?id=" +
        entry.id +
        "&enc=1&key=" +
        encodeURIComponent(wrapped) +
        "&history=drop",
      {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: out.bytes,
      }
    );
    folderKeys.set(entry.id, newKey);
    res.rotated = 1;
    res.grantees = await resealOutgoing(entry.id, newKey, res.failed, pubCache);
    return res;
  }

  // ------------------------------------------------------------------------
  // names at rest (concepts/names.md)
  // ------------------------------------------------------------------------

  // folder id -> its names_enc flag, so a create or rename does not fetch
  // the parent's info every time. Cleared by the toggle itself and by the
  // lock, like the other caches.
  const nameEncCache = new Map();

  /** URL-safe base64 (N3): the server's name validator refuses `/`, which
   *  the standard alphabet contains. Swap on the way out, swap back before
   *  any FX().b64decode - that one runs through atob, which rejects `-_`. */
  function b64url(bytes) {
    return FX().b64encode(bytes).replace(/\+/g, "-").replace(/\//g, "_");
  }

  function b64urlDecode(str) {
    return FX().b64decode(String(str).replace(/-/g, "+").replace(/_/g, "/"));
  }

  /** Is this folder flagged ("my children's names are blobs")? The root
   *  never is - the flag lives on real folders (N1). */
  async function folderNamesEnc(parentId) {
    if (parentId == null) return false;
    const cached = nameEncCache.get(parentId);
    if (cached !== undefined) return cached;
    const info = await http("/api/files/info?id=" + parentId).then((r) => r.json());
    const flagged = !!(info.entry && info.entry.names_enc);
    nameEncCache.set(parentId, flagged);
    return flagged;
  }

  /** `wrap(parentKey, utf8(name), childKeyAad(id))` as a URL-safe blob -
   *  a name is a wrapped value like any other (N3). */
  async function nameBlob(key, id, name) {
    return b64url(await FX().wrap(key, FX().utf8(name), FX().childKeyAad(id)));
  }

  /** The inverse; null when the stored bytes do not open under this key
   *  (plaintext under a flag, or a blob under the wrong parent). Note
   *  `utf8` encodes (string -> bytes); decoding goes through TextDecoder. */
  async function namePlain(key, id, blob) {
    try {
      return new TextDecoder().decode(
        await FX().unwrap(key, b64urlDecode(blob), FX().childKeyAad(id))
      );
    } catch (_) {
      return null;
    }
  }

  /** A mount's label (N4): `display_name`, wrapped under the shared
   *  node's key with the share AAD - the grantee opens it with the key
   *  their envelope already carries. `state.username` is the grantee, the
   *  same AAD the sharer sealed with. */
  async function mountPlain(id, blob) {
    const key = shareKeys.get(id);
    if (key === undefined) return null;
    try {
      return new TextDecoder().decode(
        await FX().unwrap(key, b64urlDecode(blob), FX().shareEnvelopeAad(id, state.username))
      );
    } catch (_) {
      return null;
    }
  }

  /** Decrypt one row's name in place (N2): the name lives under the
   *  PARENT's key, so the chain walk resolves it exactly like a record.
   *  Single-row version for trash, share rows and dialogs; listings use
   *  [`decryptNames`] with the parent they already know. */
  async function decryptName(entry) {
    if (!entry || !entry.name_enc) return entry;
    const trail = await http("/api/files/breadcrumb?id=" + entry.id).then((r) => r.json());
    const crumbs = (trail.breadcrumbs || []).filter((c) => c.id != null);
    let key;
    let start;
    if (crumbs.length > 0 && shareKeys.has(crumbs[0].id)) {
      key = shareKeys.get(crumbs[0].id);
      start = 1;
    } else {
      key = state.session.rootKey;
      start = 0;
    }
    for (let i = start; i < crumbs.length; i++) {
      const c = crumbs[i];
      if (c.id === entry.id) {
        // The row itself: `key` is its parent's, which wraps its name.
        const plain = await namePlain(key, c.id, entry.name);
        if (plain !== null) entry.name = plain;
        break;
      }
      if (!c.enc_key) break;
      try {
        key = await FX().unwrapChildKey(key, c.id, c.enc_key);
      } catch (_) {
        break;
      }
    }
    return entry;
  }

  /** Decrypt every listed row's name in place - one parent key, fetched
   *  once (N2). Rows that do not open are left as stored: a listing must
   *  never throw because one name is mid-walk. */
  async function decryptNames(entries, parentId) {
    if (!entries || !entries.some((e) => e.name_enc)) return entries;
    const key = parentId == null ? state.session.rootKey : await chainKey(parentId);
    for (const e of entries) {
      if (!e.name_enc) continue;
      // A mount row's name is the share's display label (N4): wrapped
      // under the node's key with the share AAD, not under a parent.
      const plain = shareKeys.has(e.id)
        ? await mountPlain(e.id, e.name)
        : await namePlain(key, e.id, e.name);
      if (plain !== null) e.name = plain;
    }
    return entries;
  }

  /** Decrypt the breadcrumb's own names in place, walking the same chain
   *  resolveFileKey walks - unwrap each crumb's name with the key ABOVE
   *  it, then descend through its record. The last crumb (the folder we
   *  are in) keeps its `names_enc` flag intact: that is the path answer
   *  the create flows read. */
  async function decryptCrumbs(crumbs) {
    if (!crumbs || !crumbs.some((c) => c.name_enc)) return crumbs;
    let key;
    let start;
    if (crumbs.length > 0 && crumbs[0].id != null && shareKeys.has(crumbs[0].id)) {
      key = shareKeys.get(crumbs[0].id);
      start = 1;
    } else {
      key = state.session.rootKey;
      start = 0;
    }
    // The mount crumb (start === 1) is skipped by the loop below - its
    // record comes from the envelope - but its NAME still has to open:
    // the share's display label, same key, different AAD (N4).
    if (start === 1 && crumbs[0] && crumbs[0].name_enc) {
      const plain = await mountPlain(crumbs[0].id, crumbs[0].name);
      if (plain !== null) crumbs[0].name = plain;
    }
    for (let i = start; i < crumbs.length; i++) {
      const c = crumbs[i];
      if (c.id == null) continue;
      if (c.name_enc) {
        const plain = await namePlain(key, c.id, c.name);
        if (plain !== null) c.name = plain;
      }
      if (!c.enc_key) break;
      try {
        key = await FX().unwrapChildKey(key, c.id, c.enc_key);
      } catch (_) {
        break;
      }
    }
    return crumbs;
  }

  /** The name to PUT in a rename (N2/N6): the plaintext when the parent
   *  is unflagged, the id-bound blob when it is flagged - the row exists,
   *  so childKeyAad(id) can bind it. */
  async function wrapRename(parentId, id, name) {
    if (!(await folderNamesEnc(parentId))) return name;
    const key = parentId == null ? state.session.rootKey : await chainKey(parentId);
    return await nameBlob(key, id, name);
  }

  /** A create under a flagged folder needs the row id for its AAD (N3),
   *  which does not exist yet - so the row is first created under a random
   *  server-meaningless name and renamed to the id-bound blob right after
   *  (two-phase, never plaintext to the server). Returns null when the
   *  parent is unflagged: the caller uses the real name, one request. */
  async function newRowName(parentId) {
    if (!(await folderNamesEnc(parentId))) return null;
    return "n" + b64url(FX().randomBytes(16));
  }

  /** The second phase: rename the fresh row to its real, wrapped name. */
  async function wrappedNameFor(parentId, id, name) {
    if (!(await folderNamesEnc(parentId))) return name;
    const key = parentId == null ? state.session.rootKey : await chainKey(parentId);
    return await nameBlob(key, id, name);
  }

  /** ensureFolder with names at rest (N5): under a flag the server's
   *  name lookup can never match (it compares ciphertext to plaintext),
   *  so the client lists the parent's children, decrypts them and
   *  matches itself; a miss creates the folder under a temp name and
   *  renames it to the id-bound blob. Unflagged parents take the server's
   *  own endpoint unchanged. Returns the server's `{entry}` shape. */
  async function ensureFolder(parentId, segment) {
    if (!(await folderNamesEnc(parentId))) {
      return await http(
        "/api/files/folder/ensure",
        jsonCall("POST", { parent_id: parentId, name: segment })
      ).then((r) => r.json());
    }
    const list = await http(
      parentId == null ? "/api/files" : "/api/files?parent=" + parentId
    ).then((r) => r.json());
    for (const e of list.entries || []) {
      if (!e.is_dir) continue;
      const plain = await decryptName(e);
      if (plain.name === segment) return { entry: e };
    }
    const temp = await newRowName(parentId);
    const created = await http(
      "/api/files/folder",
      jsonCall("POST", { parent_id: parentId, name: temp })
    ).then((r) => r.json());
    const wrapped = await wrappedNameFor(parentId, created.entry.id, segment);
    if (wrapped !== temp) {
      await http(
        "/api/files/rename",
        jsonCall("POST", { id: created.entry.id, name: wrapped })
      );
      created.entry.name = segment; // the listing below decrypts anyway
    }
    return created;
  }

  /** The mount label for a share of a name-enc row (N4): wrapped under
   *  the NODE's own key - the key the share's envelope carries - with the
   *  share AAD, so the grantee opens it with what they already hold.
   *  Returns null for plaintext rows: the server derives their label, as
   *  it always did. */
  async function shareLabel(entry, grantee) {
    if (!entry || !entry.name_enc) return null;
    const key = await resolveFileKey(entry);
    return b64url(
      await FX().wrap(key, FX().utf8(entry.name), FX().shareEnvelopeAad(entry.id, grantee))
    );
  }

  /**
   * Flag or unflag a folder's names (N13): wrap (or unwrap) every name
   * below it first, then flip `PUT /api/files/nameenc` - the cascade
   * marks exactly the rows this walk rewrote, so no reader ever meets a
   * mark without the blob. Each step is idempotent (unwrap-probe first),
   * so a cancelled walk is finished by running it again.
   *
   * opts: { onProgress({i,n,name}), cancelled() } like migrateTree.
   * Returns { rows, failed: [], cancelled }.
   */
  async function setNamesEncrypted(folderId, flag, opts) {
    if (!(await requestKeys())) throw new Error(t("enc.migrate.cancelled"));
    const onProgress = opts && opts.onProgress || function () {};
    const cancelled = opts && opts.cancelled || function () {
      return false;
    };
    const res = { rows: 0, failed: [], cancelled: false };

    // Pass 1: every row below the folder, breadth-first (names only, so
    // this is cheap even on a large tree).
    const rows = [];
    const queue = [folderId];
    while (queue.length > 0) {
      if (cancelled()) {
        res.cancelled = true;
        return res;
      }
      const parent = queue.shift();
      const list = await http("/api/files?parent=" + parent).then((r) => r.json());
      for (const e of list.entries || []) {
        rows.push({ entry: e, parent: parent });
        if (e.is_dir) queue.push(e.id);
      }
    }

    // Pass 2: one rename per row that actually changes state.
    for (let i = 0; i < rows.length; i++) {
      if (cancelled()) {
        res.cancelled = true;
        return res;
      }
      const row = rows[i];
      onProgress({ i: i + 1, n: rows.length, name: row.entry.name });
      try {
        const key =
          row.parent == null ? state.session.rootKey : await chainKey(row.parent);
        const plain = await namePlain(key, row.entry.id, row.entry.name);
        if (flag && plain === null) {
          // Still plaintext (or a re-run after a cancel): wrap it.
          const blob = await nameBlob(key, row.entry.id, row.entry.name);
          await http(
            "/api/files/rename",
            jsonCall("POST", { id: row.entry.id, name: blob })
          );
        } else if (!flag && plain !== null) {
          // Still a blob: write the plaintext back.
          await http(
            "/api/files/rename",
            jsonCall("POST", { id: row.entry.id, name: plain })
          );
        }
        res.rows++;
      } catch (err) {
        res.failed.push(row.entry.name + ": " + ((err && err.message) || err));
      }
    }

    if (!res.cancelled) {
      await http(
        "/api/files/nameenc",
        jsonCall("PUT", { id: folderId, flag: flag ? 1 : 0 })
      );
      nameEncCache.set(folderId, !!flag);
    }
    return res;
  }

  async function download(entry) {
    if (state.status !== "unlocked") throw new Error(t("enc.err.download"));
    const res = await http("/api/files/download?id=" + entry.id);
    const body = new Uint8Array(await res.arrayBuffer());
    const fileKey = await resolveFileKey(entry);
    const out = await heavy("decryptBytes", [entry.id, fileKey, body], [body.buffer]);
    const blob = new Blob([out.bytes], { type: FX().mimeForDownload(entry.name) });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = entry.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  /**
   * The capture date of a photo, read from plaintext bytes - the caller
   * has them either before encrypting (the upload) or just after
   * decrypting (a thumbnail): EXIF DateTimeOriginal, falling back to
   * DateTime, as the naive wall time the timeline groups by
   * ("2026-06-14T18:23:05", camera-local). Best-effort: a file without a
   * readable date returns null and stays on its modification date.
   * JPEG only; a video's container date waits its turn.
   */
  function captureDateOf(bytes) {
    try {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null;
      let pos = 2;
      while (pos + 4 <= view.byteLength) {
        if (view.getUint8(pos) !== 0xff) return null;
        const marker = view.getUint8(pos + 1);
        if (marker === 0xda || marker === 0xd9) return null; // past the EXIF
        const len = view.getUint16(pos + 2);
        if (len < 2) return null;
        // APP1 with the "Exif\0\0" header: the TIFF block behind it.
        if (marker === 0xe1 && view.getUint32(pos + 4) === 0x45786966) {
          return exifDate(view, pos + 10, Math.min(pos + 2 + len, view.byteLength));
        }
        pos += 2 + len;
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /** The EXIF dates of one TIFF block: DateTimeOriginal over DateTime. */
  function exifDate(view, tiff, end) {
    const le = view.getUint16(tiff) === 0x4949;
    const u16 = (o) => view.getUint16(o, le);
    const u32 = (o) => view.getUint32(o, le);
    if (u16(tiff + 2) !== 42) return null;
    const asciiAt = (e) => {
      const n = u32(e + 4);
      const off = n > 4 ? u32(e + 8) + tiff : e + 8;
      if (n < 1 || off + n > end) return null;
      let s = "";
      for (let k = 0; k < n - 1; k++) s += String.fromCharCode(view.getUint8(off + k));
      return s;
    };
    const scan = (at, tags) => {
      const out = {};
      if (at + 2 > end) return out;
      const count = u16(at);
      for (let i = 0; i < count; i++) {
        const e = at + 2 + i * 12;
        if (e + 12 > end) break;
        const tag = u16(e);
        if (tags.indexOf(tag) < 0) continue;
        out[tag] = tag === 0x8769 ? u32(e + 8) : asciiAt(e);
      }
      return out;
    };
    const ifd0 = scan(tiff + u32(tiff + 4), [0x0132, 0x8769]);
    let raw = null;
    if (typeof ifd0[0x8769] === "number") raw = scan(tiff + ifd0[0x8769], [0x9003])[0x9003];
    return naiveStamp(raw || ifd0[0x0132]);
  }

  /** EXIF's "2026:06:14 18:23:05" as the timeline's naive stamp. */
  function naiveStamp(raw) {
    if (typeof raw !== "string") return null;
    const m = raw.trim().match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    return m ? m[1] + "-" + m[2] + "-" + m[3] + "T" + m[4] + ":" + m[5] + ":" + m[6] : null;
  }

  /** [`captureDateOf`] for a blob: only the head is read (EXIF lives
   *  there), so a 4K video costs a kilobyte. */
  async function captureDateFromBlob(blob) {
    try {
      const head = new Uint8Array(await blob.slice(0, 262144).arrayBuffer());
      return captureDateOf(head);
    } catch (_) {
      return null;
    }
  }

  /**
   * Fetch, decrypt and hand back the plaintext as a Blob - the phase 2
   * preview (ENCRYPTION.md 12): images, video, audio, PDF and HTML open in
   * the lightbox instead of being refused. The walk is `download`'s - the
   * container comes from the download endpoint (the only route that serves
   * ciphertext), the row key resolves, the worker decrypts - and only the
   * last step differs: the bytes stay in memory for a renderer instead of
   * being saved under a name, so the MIME type is mimeForPreview's (the
   * real, renderable type - an HTML preview must reach the frame as HTML
   * and be sandboxed there, not forced to octet-stream by the download map).
   * The caller owns the object URL and its lifetime.
   */
  async function previewBlob(entry) {
    if (state.status !== "unlocked") throw new Error(t("enc.err.preview"));
    const res = await http("/api/files/download?id=" + entry.id);
    const body = new Uint8Array(await res.arrayBuffer());
    const fileKey = await resolveFileKey(entry);
    const out = await heavy("decryptBytes", [entry.id, fileKey, body], [body.buffer]);
    return new Blob([out.bytes], { type: FX().mimeForPreview(entry.name) });
  }

  /**
   * Write an office result back into an encrypted row (concepts/office.md
   * section 16): the engine's plaintext gets re-encrypted under the row's
   * own file key - the key does not change on overwrite (DECISION 5), so
   * the row's key record travels back verbatim with the write.
   */
  async function encryptOfficeResult(entry, plain) {
    if (state.status !== "unlocked") throw new Error(t("enc.err.open"));
    if (!entry.enc_key) throw new Error(t("enc.err.unkeyed"));
    const fileKey = await resolveFileKey(entry);
    const out = await heavy("encryptBytes", [entry.id, fileKey, plain], [plain.buffer]);
    const saved = await http(
      "/api/files/content?id=" + entry.id + "&enc=1&key=" +
        encodeURIComponent(entry.enc_key),
      {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: out.bytes,
      }
    ).then((r) => r.json());
    return (saved && saved.entry) || entry;
  }

  /**
   * The search index's envelope (concepts/search.md section 12): the
   * plaintext index sealed under a dedicated child key of the root and
   * wrapped inside a small JSON envelope the server can store as-is.
   * The AAD is a fixed id (0) - the index is not a row, it borrows
   * the container format.
   */
  const INDEX_ID = 0;

  /** Seal an index. A previous envelope's key is reused, so rebuilds
   *  keep one record valid across saves (rotation re-wraps, nothing
   *  re-encrypts). */
  async function encryptIndex(plain, previousEnvelope) {
    if (state.status !== "unlocked") throw new Error(t("enc.err.open"));
    let key = null;
    if (previousEnvelope) {
      try {
        const prev =
          typeof previousEnvelope === "string"
            ? JSON.parse(previousEnvelope)
            : previousEnvelope;
        key = await FX().unwrapChildKey(state.session.rootKey, INDEX_ID, prev.rec);
      } catch (e) {
        key = null; // a foreign or broken envelope: a fresh key, the old blob dies
      }
    }
    if (!key) key = FX().randomBytes(32);
    const out = await heavy("encryptBytes", [INDEX_ID, key, plain], [plain.buffer]);
    const rec = await FX().wrapChildKey(state.session.rootKey, INDEX_ID, key);
    return JSON.stringify({ v: 1, rec: rec, idx: b64url(out.bytes) });
  }

  /** Open an index envelope back into its plaintext bytes. */
  async function decryptIndex(envelope) {
    if (state.status !== "unlocked") throw new Error(t("enc.err.open"));
    const env =
      typeof envelope === "string" ? JSON.parse(envelope) : envelope;
    const key = await FX().unwrapChildKey(state.session.rootKey, INDEX_ID, env.rec);
    const bytes = b64urlDecode(env.idx);
    const out = await heavy("decryptBytes", [INDEX_ID, key, bytes], [bytes.buffer]);
    return out.bytes;
  }

  /**
   * Read an encrypted row back as text for the editor.
   *
   * `/api/files/preview` refuses ciphertext outright - it has no plaintext
   * to describe - and `/api/files/content` is PUT-only (the editor's write
   * side), so the read side goes through the download endpoint and turns the
   * FXE1 container back into text here.
   */
  async function readText(entry) {
    if (state.status !== "unlocked") throw new Error(t("enc.err.open"));
    if (!entry.enc_key) throw new Error(t("enc.err.unkeyed"));
    const res = await http("/api/files/download?id=" + entry.id);
    const body = new Uint8Array(await res.arrayBuffer());
    const fileKey = await resolveFileKey(entry);
    const out = await heavy("decryptBytes", [entry.id, fileKey, body], [body.buffer]);
    return new TextDecoder().decode(out.bytes);
  }

  /**
   * Encrypt text and store it as this row's content in one request.
   *
   * A row that already has a record keeps its key (DECISION 5: no rotation
   * on overwrite) and sends the stored wrapper back verbatim - which is also
   * what makes a share's UPDATE grantee safe here: they re-encrypt with the
   * key the envelope gave them, and the owner's wrapper, which they cannot
   * produce, never changes (5.5). Only a plaintext row gains a record, and
   * that one is wrapped under its folder's key so the chain below the
   * folder stays walkable.
   */
  async function writeText(entry, text, dropHistory) {
    if (state.status !== "unlocked") throw new Error(t("enc.err.save"));
    const plain = new TextEncoder().encode(text);
    let fileKey;
    let wrappedKey;
    if (entry.enc_key) {
      fileKey = await resolveFileKey(entry);
      wrappedKey = entry.enc_key;
    } else {
      fileKey = FX().randomBytes(32);
      const parentKey = await ensureChainKey(entry.parent_id);
      wrappedKey = await FX().wrapChildKey(parentKey, entry.id, fileKey);
    }
    const out = await heavy("encryptBytes", [entry.id, fileKey, plain], [plain.buffer]);
    // `dropHistory` is the zone-promoted save (ENCRYPTION.md phase 4): it
    // replaces plaintext with ciphertext, so the plaintext history it would
    // otherwise pin goes with the plaintext itself.
    const res = await http(
      "/api/files/content?id=" +
        entry.id +
        "&enc=1&key=" +
        encodeURIComponent(wrappedKey) +
        (dropHistory ? "&history=drop" : ""),
      {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: out.bytes,
      }
    );
    return (await res.json()).entry;
  }

  // ---- recovery key on demand (5.7, phase 4) ----------------------------

  /**
   * Show the stored recovery key again. `null` for a row set up before the
   * column existed - the UI answers those with "issue a new key" instead.
   */
  async function recoveryView(passphrase) {
    if (!state.keys) return null;
    return FX().viewRecovery(state.keys, passphrase, derive);
  }

  /**
   * Issue a new recovery key: the passphrase opens the ARK first, both
   * envelopes are produced here and the PUT stores them - the old key dies
   * with that request. Returns the new key as hex.
   */
  async function recoveryRotate(passphrase) {
    if (!state.keys) throw new Error(t("recovery.none"));
    const out = await FX().rotateRecovery(state.keys, passphrase, derive);
    await http(
      "/api/keys/recovery",
      jsonCall("PUT", {
        wrapped_ark_recovery: out.wrapped_ark_recovery,
        wrapped_recovery: out.wrapped_recovery,
      })
    );
    return out.recoveryHex;
  }

  // ------------------------------------------------------------------------
  // Wiring
  // ------------------------------------------------------------------------

  let wired = false;

  function wire() {
    if (wired) return;
    wired = true;

    const on = (id, fn) => {
      const el = $(id);
      if (el) el.addEventListener("click", fn);
    };

    const badge = $("enc-badge");
    if (badge) {
      badge.addEventListener("click", () => {
        if (state.status === "setup") openPane("setup");
        else if (state.status === "locked") openPane("unlock");
        else {
          $("enc-info-fp").textContent = state.fingerprint
            ? FX().formatFingerprint(state.fingerprint)
            : "—";
          openPane("info");
        }
      });
    }

    on("enc-setup-go", runSetup);
    on("enc-setup-cancel", closeModal);
    on("enc-saved-dl", downloadRecoveryKey);
    on("enc-saved-go", finishSetup);
    on("enc-unlock-go", runUnlock);
    on("enc-unlock-cancel", closeModal);
    on("enc-unlock-recover", () => openPane("recover"));
    on("enc-rcv-go", runRecover);
    on("enc-rcv-back", () => openPane("unlock"));
    on("enc-info-close", closeModal);
    on("enc-info-lock", lockNow);

    // Enter submits in whichever pane is showing (buttons are type=button).
    const enterTo = (inputId, buttonId) => {
      const el = $(inputId);
      if (!el) return;
      el.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        const btn = $(buttonId);
        if (btn && !btn.disabled) btn.click();
      });
    };
    enterTo("enc-setup-pass", "enc-setup-go");
    enterTo("enc-setup-pass2", "enc-setup-go");
    enterTo("enc-unlock-pass", "enc-unlock-go");
    enterTo("enc-rcv-pass2", "enc-rcv-go");

    // The setup button arms on whichever fields are actually showing: one in
    // the default login mode, both once a separate passphrase is chosen.
    const armSetup = () => {
      const go = $("enc-setup-go");
      if (!go) return;
      const reuseLogin = $("enc-use-login").checked;
      const pass = $("enc-setup-pass").value;
      go.disabled = !pass || (!reuseLogin && pass !== $("enc-setup-pass2").value);
    };

    // DECISION 3: "reuse login password" is pre-selected, the separate
    // passphrase one click away. The choice changes more than a label - the
    // default mode sends the string to the server once for verification,
    // while a separate passphrase never leaves this browser - so the wording
    // and the autofill hint have to follow it.
    const syncSecretMode = () => {
      const reuseLogin = $("enc-use-login").checked;
      $("enc-setup-pass-label").textContent = reuseLogin
        ? t("enc.setup.passLabel")
        : t("enc.passphrase");
      $("enc-setup-pass").setAttribute(
        "autocomplete",
        reuseLogin ? "current-password" : "new-password"
      );
      $("enc-setup-row2").style.display = reuseLogin ? "none" : "";
      $("enc-setup-hint").textContent = reuseLogin
        ? t("enc.setup.hintLogin")
        : t("enc.setup.hintSep");
      for (const id of ["enc-use-login", "enc-use-pass"]) {
        const el = $(id);
        const wrap = el && el.closest ? el.closest(".enc-option") : null;
        if (wrap) wrap.classList.toggle("is-on", el.checked);
      }
      armSetup();
    };
    for (const id of ["enc-use-login", "enc-use-pass"]) {
      const el = $(id);
      if (el) el.addEventListener("change", syncSecretMode);
    }
    syncSecretMode();
    // A language switch repaints the badge and the setup pane's dynamic
    // texts (i18n.js fires this once the dictionary has swapped).
    document.addEventListener("fxcloud:langchange", () => {
      render();
      syncSecretMode();
    });
    for (const id of ["enc-setup-pass", "enc-setup-pass2"]) {
      const el = $(id);
      if (el) el.addEventListener("input", armSetup);
    }
    armSaved();

    const ack = $("enc-saved-ack");
    if (ack) ack.addEventListener("change", armSaved);

    const backdrop = $("enc-modal");
    if (backdrop) {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeModal();
      });
    }
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (backdrop && backdrop.style.display !== "none") closeModal();
    });
  }

  // ------------------------------------------------------------------------
  // Public surface for app.js
  // ------------------------------------------------------------------------

  globalThis.FXEnc = {
    init: init,
    onChange: (fn) => listeners.push(fn),
    status: () => state.status,
    unlocked: () => state.status === "unlocked",
    enabled: () => state.status === "unlocked" || state.status === "locked",
    requestKeys: requestKeys,
    encryptUpload: encryptUpload,
    migrateTree: migrateTree,
    rekeyTree: rekeyTree,
    rotateFileKey: rotateFileKey,
    // names at rest (concepts/names.md)
    folderNamesEnc: folderNamesEnc,
    decryptName: decryptName,
    decryptNames: decryptNames,
    decryptCrumbs: decryptCrumbs,
    wrapRename: wrapRename,
    newRowName: newRowName,
    wrappedNameFor: wrappedNameFor,
    ensureFolder: ensureFolder,
    shareLabel: shareLabel,
    setNamesEncrypted: setNamesEncrypted,
    recoveryView: recoveryView,
    recoveryRotate: recoveryRotate,
    setAutoUnlock: setAutoUnlock,
    readText: readText,
    writeText: writeText,
    download: download,
    previewBlob: previewBlob,
    encryptOfficeResult: encryptOfficeResult,
    encryptIndex: encryptIndex,
    decryptIndex: decryptIndex,
    // capture dates of decrypted/uploaded plaintext (the timeline's
    // taken_at for encrypted rows)
    captureDateOf: captureDateOf,
    captureDateFromBlob: captureDateFromBlob,
    // key hierarchy + sharing (5.2 / 5.5), used by the share dialog and the
    // move path in app.js
    shareEnvelope: shareEnvelope,
    rewrapForParent: rewrapForParent,
    formatFingerprint: (hex) => FX().formatFingerprint(hex),
    lockNow: lockNow,
    isEncrypted: (entry) => !!entry && entry.enc_version > 0,
  };
})();
