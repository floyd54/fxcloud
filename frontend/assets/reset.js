// The password reset page: two states (the "forgot" form without a
// token, the reset with one) and one honest warning - the encrypted
// files of an account are locked with the OLD password, so the recovery
// key field is the difference between "the password is new" and "the
// data is back" (ENCRYPTION.md 5.7). Everything crypto here is
// fxcrypto's, main-thread argon2 and all: no session exists yet.
(function () {
  "use strict";
  const params = new URLSearchParams(location.search);
  const token = params.get("token") || "";
  const forgotForm = document.getElementById("forgot-form");
  const resetForm = document.getElementById("reset-form");
  const msg = document.getElementById("reset-msg");

  function t(key) {
    return globalThis.I18N ? globalThis.I18N.t(key) : key;
  }

  function say(text, isError) {
    msg.textContent = text || "";
    msg.className = isError ? "settings-status error" : "settings-status";
  }

  if (globalThis.I18N) globalThis.I18N.apply(document);

  if (token) {
    forgotForm.hidden = true;
    resetForm.hidden = false;
  }

  // The "forgot" half: the server answers one uniform sentence, and so
  // does this page - a mailbox must not be readable from a username.
  forgotForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await fetch("/api/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: document.getElementById("forgot-user").value.trim(),
        }),
      });
    } catch (_) {
      /* the sentence below is the same either way */
    }
    say(t("reset.sent"), false);
    forgotForm.hidden = true;
  });

  // The reset half: with a recovery key the key material is opened and
  // rewrapped right here (the ARK under the new password); without one
  // the password still changes and the encrypted content stays locked.
  resetForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pass = document.getElementById("reset-pass").value;
    const pass2 = document.getElementById("reset-pass2").value;
    if (pass.length < 8 || pass !== pass2) return say(t("reset.check"), true);
    const rcv = document.getElementById("reset-rcv").value.trim();
    let keysHalf = null;
    if (rcv) {
      try {
        const res = await fetch("/api/reset/keys", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: token }),
        });
        if (!res.ok) throw new Error("expired");
        const body = await res.json();
        if (!body.keys) throw new Error("nokeys");
        const session = await FXCrypto.openWithRecovery(
          body.keys,
          FXCrypto.fromHex(rcv)
        );
        keysHalf = await FXCrypto.rewrapAccount(session.ark, pass, undefined);
        keysHalf.kdf_params = Object.assign({}, keysHalf.kdf_params, {
          secret: "login",
        });
      } catch (_) {
        return say(t("reset.rcvBad"), true);
      }
    }
    let done;
    try {
      const res = await fetch("/api/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token, password: pass, keys: keysHalf }),
      });
      if (!res.ok) throw new Error("invalid");
      done = await res.json();
    } catch (_) {
      return say(t("reset.failed"), true);
    }
    resetForm.hidden = true;
    say(done.keys_restored ? t("reset.doneKeys") : t("reset.doneLocked"), false);
  });
})();
