use std::path::PathBuf;

use anyhow::Context;

/// Runtime configuration for the fxcloud server.
///
/// All values can be overridden via environment variables so a single binary
/// can be pointed at different data locations without recompiling.
#[derive(Clone)]
pub struct Config {
    /// Address to bind the HTTP server to, e.g. `127.0.0.1` or `0.0.0.0`.
    pub bind: String,
    /// TCP port to listen on.
    pub port: u16,
    /// Directory where the database and file blobs are stored.
    pub data_dir: PathBuf,
    /// Lifetime of a login session in seconds (default: 7 days; slides
    /// while the session is in use).
    pub session_ttl: i64,
    /// Set the `Secure` attribute on session cookies. Enable this when serving
    /// over HTTPS (e.g. behind a TLS-terminating reverse proxy).
    pub secure_cookie: bool,
    /// Maximum request-body size for uploads, in bytes (multipart upload).
    /// Must exceed the largest single file; the multipart envelope adds a little
    /// overhead on top of the file itself.
    pub max_upload_bytes: usize,
    /// Days a trashed entry is kept before the background purge removes it
    /// together with its blob content (default: 30).
    pub trash_days: i64,
    /// Interval of the trash purge sweep in seconds (default: hourly). Kept
    /// configurable so tests can age entries out without waiting.
    pub trash_sweep_secs: u64,
    /// Where the automatic database backups go (default: `<data>/backups`).
    /// Point this at a second disk: a backup only saves you when it does
    /// not share the database's fate (Audit.md F12).
    pub backup_dir: PathBuf,
    /// Seconds between database backups (default: daily). The first one
    /// runs at startup regardless; 0 keeps only that one.
    pub backup_secs: u64,
    /// Backup generations to keep (default: 14). Oldest dropped first.
    pub backup_keep: usize,
    /// Seconds between blob scrub passes: re-read every blob, compare with
    /// its stored checksum, backfill the ones that have none yet (default:
    /// weekly - a full read of the blob store is not a daily job). 0 keeps
    /// only the startup pass, which always runs.
    pub scrub_secs: u64,
    /// Public origin of this instance for WebAuthn (passkeys), e.g.
    /// `https://cloud.example.com`.
    ///
    /// WebAuthn binds credentials to an exact origin and to the origin's
    /// host without port (the rpId), so behind a reverse proxy that
    /// rewrites `Host` this is the one place to say what browsers actually
    /// see. Unset (the default), both are derived per request from
    /// `X-Forwarded-Proto` / `FXCLOUD_SECURE_COOKIE` and `Host`.
    pub webauthn_origin: Option<String>,
    /// Origins a native Credential Manager assertion may claim
    /// (`android:apk-key-hash:...`, comma-separated in
    /// FXCLOUD_WEBAUTHN_ANDROID_ORIGIN). Empty (the default) keeps
    /// the web's rule: only the derived origin verifies.
    pub webauthn_android_origins: Vec<String>,
    /// The login page's deployment notice (concepts/android.md, login
    /// banner): rendered server-side into login.html and served via
    /// /api/login-banner for the app. Empty (the default) renders
    /// nothing at all.
    pub login_banner: String,
    /// Per-language overrides of that notice
    /// (`FXCLOUD_LOGIN_BANNER_EN/_DE/_FR/_IT/_ES/_TLH`): the
    /// resolved language picks the text, the base notice is the
    /// fallback for every language without an override - and for
    /// anything the whitelist does not know (an unsupported system
    /// language is English, by the chain in `resolve_lang`).
    pub login_banner_i18n: std::collections::HashMap<String, String>,
    /// Registrations allowed per source address per ten minutes
    /// (10 by default - a personal cloud registers a handful in its
    /// whole life, never ten in ten minutes; closed tests behind
    /// carrier-grade NAT share one address across many households
    /// and can raise it via FXCLOUD_REGISTER_BUDGET).
    pub register_budget: u32,
    /// Office integration (concepts/office.md): the engine's base URL as the
    /// *browser* sees it, `http(s)://host[:port][/prefix]`. Unset (the
    /// default) means the feature is off - no office routes, no CSP change,
    /// no UI (decision 3).
    pub office_url: Option<String>,
    /// `scheme://host[:port]` of `office_url`: the only part that may go
    /// into the CSP (`frame-src`, `form-action`); a path is never a CSP
    /// source.
    pub office_origin: Option<String>,
    /// HMAC key for the WOPI access tokens `/api/office/start` mints.
    /// Required together with `office_url`; it never leaves the process -
    /// the browser only ever sees single tokens.
    pub office_secret: Option<String>,
    /// URL the *engine container* uses to reach fxcloud (the WOPISrc base):
    /// `FXCLOUD_OFFICE_WOPI_BASE`, else `FXCLOUD_ORIGIN`, else the origin
    /// derived from the start request (concepts/office.md section 8 - the
    /// WOPI leg deliberately bypasses the reverse proxy).
    pub office_wopi_base: Option<String>,
    /// How the browser opens the editor: a form POST (the official WOPI
    /// host page - the OnlyOffice/Euro-Office flow) or a plain iframe GET
    /// (Collabora's flow). `FXCLOUD_OFFICE_EMBED`, default `form`.
    pub office_embed: OfficeEmbed,
    /// Recipients of the administrator emails (comma-separated,
    /// `FXCLOUD_ADMIN_EMAIL`): a registration awaiting activation, damaged
    /// blobs, a failed backup. Empty = the feature is off (src/mailer.rs).
    pub admin_email: Vec<String>,
    /// SMTP relay for those mails (`FXCLOUD_SMTP_HOST`); `None` = off.
    pub smtp_host: Option<String>,
    /// Relay port (`FXCLOUD_SMTP_PORT`, default 587).
    pub smtp_port: u16,
    /// Optional relay credentials (`FXCLOUD_SMTP_USER` / `_PASS`).
    pub smtp_user: Option<String>,
    pub smtp_pass: Option<String>,
    /// How to reach the relay (`FXCLOUD_SMTP_TLS`).
    pub smtp_tls: SmtpTls,
    /// Sender address (`FXCLOUD_MAIL_FROM`); defaults to
    /// `fxcloud@<FXCLOUD_ORIGIN host>`.
    pub mail_from: String,
}

/// How the SMTP relay is reached (`FXCLOUD_SMTP_TLS`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum SmtpTls {
    /// STARTTLS after the greeting (port 587) - the default.
    #[default]
    Starttls,
    /// Implicit TLS from the first byte (port 465).
    Implicit,
    /// A plain hop - only honest for a relay on loopback or a socket.
    None,
}

/// The startup line prints the effective configuration - that is how
/// misconfigures get found - but with the secrets redacted: the journal
/// is not a password manager (field report: the SMTP password and the
/// office secret were sitting in every start's log).
impl std::fmt::Debug for Config {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Config")
            .field("bind", &self.bind)
            .field("port", &self.port)
            .field("data_dir", &self.data_dir)
            .field("session_ttl", &self.session_ttl)
            .field("secure_cookie", &self.secure_cookie)
            .field("max_upload_bytes", &self.max_upload_bytes)
            .field("trash_days", &self.trash_days)
            .field("trash_sweep_secs", &self.trash_sweep_secs)
            .field("backup_dir", &self.backup_dir)
            .field("backup_secs", &self.backup_secs)
            .field("backup_keep", &self.backup_keep)
            .field("scrub_secs", &self.scrub_secs)
            .field("webauthn_origin", &self.webauthn_origin)
            .field("webauthn_android_origins", &self.webauthn_android_origins)
            .field("login_banner", &self.login_banner)
            .field("login_banner_i18n", &self.login_banner_i18n)
            .field("register_budget", &self.register_budget)
            .field("office_url", &self.office_url)
            .field("office_origin", &self.office_origin)
            .field(
                "office_secret",
                &self.office_secret.as_ref().map(|_| "<set>"),
            )
            .field("office_wopi_base", &self.office_wopi_base)
            .field("office_embed", &self.office_embed)
            .field("admin_email", &self.admin_email)
            .field("smtp_host", &self.smtp_host)
            .field("smtp_port", &self.smtp_port)
            .field("smtp_user", &self.smtp_user)
            .field("smtp_pass", &self.smtp_pass.as_ref().map(|_| "<set>"))
            .field("smtp_tls", &self.smtp_tls)
            .field("mail_from", &self.mail_from)
            .finish()
    }
}

/// The two embed flows of the office editor (concepts/office.md section 5).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum OfficeEmbed {
    /// `<form method="post">` with `access_token`/`access_token_ttl` into
    /// an iframe, target URL `.../hosting/wopi/<kind>/edit?wopisrc=...`.
    #[default]
    Form,
    /// Plain iframe `src` with the token in the query string,
    /// `.../cool.html?WOPISrc=...&access_token=...`.
    Iframe,
}

/// Split an office base URL into `(origin, base)`: the origin is what the
/// CSP may list (`scheme://host[:port]`), the base is what engine URLs are
/// appended to (it may carry a path prefix, e.g. Collabora's
/// `browser/<build>` segment). No query, fragment, userinfo or whitespace;
/// a trailing slash is dropped so callers can join with `/`.
fn office_base_parts(raw: &str) -> anyhow::Result<(String, String)> {
    let trimmed = raw.trim();
    let no_slash = trimmed.trim_end_matches('/');
    let (scheme, rest) = if let Some(rest) = no_slash.strip_prefix("https://") {
        ("https", rest)
    } else if let Some(rest) = no_slash.strip_prefix("http://") {
        ("http", rest)
    } else {
        anyhow::bail!("missing http(s):// scheme");
    };
    if rest.is_empty() {
        anyhow::bail!("missing host");
    }
    if rest.contains('?')
        || rest.contains('#')
        || rest.contains('@')
        || rest.contains(char::is_whitespace)
    {
        anyhow::bail!("no query, fragment, userinfo or whitespace allowed");
    }
    let (authority, path) = match rest.find('/') {
        Some(i) => (&rest[..i], &rest[i..]),
        None => (rest, ""),
    };
    if authority.is_empty()
        || !authority
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':' | '[' | ']'))
    {
        anyhow::bail!("host must be a plain name, address and optional port");
    }
    Ok((
        format!("{scheme}://{authority}"),
        format!("{scheme}://{authority}{path}"),
    ))
}

impl Config {
    /// Load configuration from the environment, falling back to sensible defaults.
    pub fn from_env() -> anyhow::Result<Self> {
        let bind = std::env::var("FXCLOUD_BIND").unwrap_or_else(|_| "127.0.0.1".to_string());
        let port = std::env::var("FXCLOUD_PORT")
            .ok()
            .and_then(|p| p.parse().ok())
            .unwrap_or(8080);
        let data_dir = std::env::var("FXCLOUD_DATA")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("./data"));
        // Seven days, sliding: `sliding_renewal` moves the window
        // forward while a session is in use, and the settings page lists
        // and ends the others (Audit.md F4). The old default was 30
        // days, which kept a leaked cookie alive for weeks.
        let session_ttl = std::env::var("FXCLOUD_SESSION_TTL")
            .ok()
            .and_then(|t| t.parse().ok())
            .unwrap_or(60 * 60 * 24 * 7);
        let secure_cookie = std::env::var("FXCLOUD_SECURE_COOKIE")
            .map(|v| matches!(v.as_str(), "1" | "true" | "yes" | "on"))
            .unwrap_or(false);
        let max_upload_mb: u64 = std::env::var("FXCLOUD_MAX_UPLOAD_MB")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(1024);
        let max_upload_bytes = (max_upload_mb.saturating_mul(1024 * 1024)) as usize;
        let trash_days = std::env::var("FXCLOUD_TRASH_DAYS")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(30);
        let trash_sweep_secs = std::env::var("FXCLOUD_TRASH_SWEEP_SECS")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(3600);
        let backup_dir = match std::env::var("FXCLOUD_BACKUP_DIR") {
            Ok(v) => PathBuf::from(v),
            Err(_) => data_dir.join("backups"),
        };
        let backup_secs = std::env::var("FXCLOUD_BACKUP_SECS")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(86400);
        let backup_keep: usize = std::env::var("FXCLOUD_BACKUP_KEEP")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(14);
        let backup_keep = backup_keep.max(1);
        let scrub_secs = std::env::var("FXCLOUD_SCRUB_SECS")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(604800);
        let webauthn_origin = std::env::var("FXCLOUD_ORIGIN")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty());
        // Native passkey sign-in (concepts/android.md): the exact
        // apk-key-hash origins the app's assertions may carry.
        let webauthn_android_origins = std::env::var("FXCLOUD_WEBAUTHN_ANDROID_ORIGIN")
            .ok()
            .map(|v| {
                v.split(',')
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect()
            })
            .unwrap_or_default();
        // The login page's deployment notice: configuration, not
        // markup - the renderer escapes it either way.
        let login_banner = std::env::var("FXCLOUD_LOGIN_BANNER")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .unwrap_or_default();
        // The same notice per language: FXCLOUD_LOGIN_BANNER_DE, _FR,
        // _IT, _ES and _TLH override it wherever the request's
        // language resolves (src/web/ui.rs resolve_lang); an unset or
        // empty variable leaves the base notice as the fallback for
        // that language - and anything the whitelist does not know
        // gets the base notice too (resolve_lang answers "en").
        let mut login_banner_i18n = std::collections::HashMap::new();
        for lang in ["en", "de", "fr", "it", "es", "tlh"] {
            let key = format!("FXCLOUD_LOGIN_BANNER_{}", lang.to_uppercase());
            if let Ok(v) = std::env::var(&key) {
                let v = v.trim().to_string();
                if !v.is_empty() {
                    login_banner_i18n.insert(lang.to_string(), v);
                }
            }
        }
        // The registration door's price list (F1): every accepted
        // attempt pays an Argon2 hash whether or not the name is free,
        // so the budget exists against floods - configurable because
        // carrier-grade NAT hands very different tenants the same
        // address during a test run.
        let register_budget = std::env::var("FXCLOUD_REGISTER_BUDGET")
            .ok()
            .and_then(|v| v.trim().parse::<u32>().ok())
            .filter(|v| *v > 0)
            .unwrap_or(10);

        // Office integration (concepts/office.md): the knobs belong together -
        // a stray secret or base without FXCLOUD_OFFICE_URL is a config
        // mistake, and it fails loudly instead of silently staying off.
        let office_url = std::env::var("FXCLOUD_OFFICE_URL")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty());
        for stray in [
            "FXCLOUD_OFFICE_SECRET",
            "FXCLOUD_OFFICE_WOPI_BASE",
            "FXCLOUD_OFFICE_EMBED",
        ] {
            if office_url.is_none()
                && std::env::var(stray)
                    .map(|v| !v.trim().is_empty())
                    .unwrap_or(false)
            {
                anyhow::bail!(
                    "{stray} is set but FXCLOUD_OFFICE_URL is not - office editing stays off \
                     unless the engine's URL is configured"
                );
            }
        }
        let office_embed = match std::env::var("FXCLOUD_OFFICE_EMBED") {
            Err(_) => OfficeEmbed::Form,
            Ok(raw) => match raw.trim().to_ascii_lowercase().as_str() {
                "" | "form" => OfficeEmbed::Form,
                "iframe" => OfficeEmbed::Iframe,
                other => anyhow::bail!(
                    "FXCLOUD_OFFICE_EMBED must be \"form\" or \"iframe\", got {other:?}"
                ),
            },
        };
        let (office_origin, office_url, office_secret, office_wopi_base) = match office_url {
            Some(raw) => {
                let (origin, base) = office_base_parts(&raw)
                    .context("FXCLOUD_OFFICE_URL must look like http(s)://host[:port][/prefix]")?;
                let secret = std::env::var("FXCLOUD_OFFICE_SECRET")
                    .ok()
                    .map(|v| v.trim().to_string())
                    .filter(|v| !v.is_empty())
                    .with_context(|| {
                        "FXCLOUD_OFFICE_SECRET is required with FXCLOUD_OFFICE_URL - \
                         generate one with: openssl rand -hex 32"
                    })?;
                let wopi_base = std::env::var("FXCLOUD_OFFICE_WOPI_BASE")
                    .ok()
                    .map(|v| v.trim().to_string())
                    .filter(|v| !v.is_empty())
                    .map(|raw| {
                        office_base_parts(&raw).map(|(_, base)| base).with_context(|| {
                            "FXCLOUD_OFFICE_WOPI_BASE must look like http(s)://host[:port][/path]"
                        })
                    })
                    .transpose()?;
                (Some(origin), Some(base), Some(secret), wopi_base)
            }
            None => (None, None, None, None),
        };

        // Administrator emails (src/mailer.rs): the events that need a
        // human - a registration awaiting activation, damaged blobs, a
        // failed backup. The knobs belong together: either side alone is
        // a config mistake and fails loudly instead of silently staying
        // off, like the office block above.
        let admin_email = std::env::var("FXCLOUD_ADMIN_EMAIL")
            .map(|v| {
                v.split(',')
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        let smtp_host = std::env::var("FXCLOUD_SMTP_HOST")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty());
        if admin_email.is_empty() && smtp_host.is_some() {
            anyhow::bail!(
                "FXCLOUD_SMTP_HOST is set but FXCLOUD_ADMIN_EMAIL is not - \
                 administrator emails have nowhere to go"
            );
        }
        if !admin_email.is_empty() && smtp_host.is_none() {
            anyhow::bail!(
                "FXCLOUD_ADMIN_EMAIL is set but FXCLOUD_SMTP_HOST is not - \
                 administrator emails stay off without a relay"
            );
        }
        // 465 is the implicit-TLS port by convention: forgetting
        // FXCLOUD_SMTP_TLS=implicit there is THE misconfiguration, and a
        // silent one - the handshake fails every time and only the warn
        // log shows it. A relay doing STARTTLS on 465 exists, so this is
        // a warning and not a hard error.
        if smtp_host.is_some() && std::env::var("FXCLOUD_SMTP_PORT").ok().as_deref() == Some("465")
        {
            tracing::warn!(
                "FXCLOUD_SMTP_PORT=465 with the default TLS mode starttls - if the relay \
                 expects implicit TLS (the usual on 465), set FXCLOUD_SMTP_TLS=implicit"
            );
        }
        let smtp_port = std::env::var("FXCLOUD_SMTP_PORT")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(587);
        let smtp_user = std::env::var("FXCLOUD_SMTP_USER")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty());
        let smtp_pass = std::env::var("FXCLOUD_SMTP_PASS")
            .ok()
            .filter(|v| !v.is_empty());
        let smtp_tls = match std::env::var("FXCLOUD_SMTP_TLS") {
            Err(_) => SmtpTls::Starttls,
            Ok(raw) => match raw.trim().to_ascii_lowercase().as_str() {
                "" | "starttls" => SmtpTls::Starttls,
                "implicit" => SmtpTls::Implicit,
                "none" => SmtpTls::None,
                other => anyhow::bail!(
                    "FXCLOUD_SMTP_TLS must be \"starttls\", \"implicit\" or \"none\", got {other:?}"
                ),
            },
        };
        let mail_from = std::env::var("FXCLOUD_MAIL_FROM")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| {
                // The authenticated identity is the one sender a relay is
                // guaranteed to accept (field report: "553 sender address
                // rejected: not owned by ..." on an address derived from
                // the origin instead). It wins over the origin-host guess.
                if let Some(user) = smtp_user.as_deref() {
                    return user.to_string();
                }
                let host = webauthn_origin
                    .as_deref()
                    .and_then(|o| o.split("://").nth(1))
                    .map(|h| h.split('/').next().unwrap_or(h))
                    .map(|h| h.split(':').next().unwrap_or(h))
                    .or(smtp_host.as_deref())
                    .unwrap_or("localhost");
                format!("fxcloud@{host}")
            });
        if smtp_user.is_some() && smtp_user.as_deref() != Some(mail_from.as_str()) {
            tracing::warn!(
                mail_from = %mail_from,
                smtp_user = %smtp_user.as_deref().unwrap_or_default(),
                "FXCLOUD_MAIL_FROM differs from FXCLOUD_SMTP_USER - relays that \
                 enforce the authenticated identity reject such mail (553)"
            );
        }

        let cfg = Self {
            bind,
            port,
            data_dir,
            session_ttl,
            secure_cookie,
            max_upload_bytes,
            trash_days,
            trash_sweep_secs,
            backup_dir,
            backup_secs,
            backup_keep,
            scrub_secs,
            webauthn_origin,
            webauthn_android_origins,
            login_banner,
            login_banner_i18n,
            register_budget,
            office_url,
            office_origin,
            office_secret,
            office_wopi_base,
            office_embed,
            admin_email,
            smtp_host,
            smtp_port,
            smtp_user,
            smtp_pass,
            smtp_tls,
            mail_from,
        };
        cfg.ensure_dirs().context("creating data directories")?;
        Ok(cfg)
    }

    /// Absolute path to the SQLite database file.
    pub fn db_path(&self) -> PathBuf {
        self.data_dir.join("fxcloud.db")
    }

    /// Directory holding file content blobs (laid out as
    /// `<owner>/<year>/<h1>/<h2>/<file-id>`, see the `files` module).
    pub fn blob_dir(&self) -> PathBuf {
        self.data_dir.join("blobs")
    }

    fn ensure_dirs(&self) -> std::io::Result<()> {
        std::fs::create_dir_all(&self.data_dir)?;
        std::fs::create_dir_all(self.blob_dir())?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The startup line's `?config` must never print a secret (field
    /// report: the SMTP password and the office secret sat in every
    /// start's log). The journal is not a password manager - and the
    /// dump still has to stay useful for the misconfigures it exists for.
    #[test]
    fn the_startup_dump_never_prints_secrets() {
        let cfg = Config {
            bind: "127.0.0.1".to_string(),
            port: 8080,
            data_dir: std::path::PathBuf::from("./data"),
            session_ttl: 604800,
            secure_cookie: true,
            max_upload_bytes: 1 << 20,
            trash_days: 30,
            trash_sweep_secs: 3600,
            backup_dir: std::path::PathBuf::from("./data/backups"),
            backup_secs: 86400,
            backup_keep: 14,
            scrub_secs: 604800,
            webauthn_origin: None,
            webauthn_android_origins: Vec::new(),
            login_banner: String::new(),
            login_banner_i18n: std::collections::HashMap::new(),
            register_budget: 10,
            office_url: None,
            office_origin: None,
            office_secret: Some("super-secret-office".to_string()),
            office_wopi_base: None,
            office_embed: OfficeEmbed::Form,
            admin_email: vec!["ops@example.com".to_string()],
            smtp_host: Some("mail.example.com".to_string()),
            smtp_port: 465,
            smtp_user: Some("fx@example.com".to_string()),
            smtp_pass: Some("super-secret-pass".to_string()),
            smtp_tls: SmtpTls::Implicit,
            mail_from: "fx@example.com".to_string(),
        };
        let dump = format!("{cfg:?}");
        assert!(
            !dump.contains("super-secret"),
            "a secret leaked into the startup dump: {dump}"
        );
        assert!(
            dump.contains("mail.example.com"),
            "the dump must stay useful"
        );
    }
}
