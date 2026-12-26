mod auth;
mod backup;
mod config;
mod db;
mod error;
mod files;
mod mailer;
mod media_date;
mod models;
mod sharing;
mod web;
mod webauthn;
mod webdav;

use std::io::IsTerminal;
use std::net::SocketAddr;
use std::sync::Arc;

use anyhow::Context;

use crate::config::Config;
use crate::db::Db;
use crate::web::state::AppState;

/// Text of `fxcloud --help`: the flags plus the environment knobs, kept in
/// step with `Config::from_env` and INSTALL.md's configuration table.
const HELP: &str = "\
fxcloud - a personal cloud in a single binary

usage: fxcloud [--version] [--help]

Without arguments fxcloud starts the HTTP server. Configuration comes from
environment variables:

  FXCLOUD_BIND             listen address (default 127.0.0.1)
  FXCLOUD_PORT             listen port (default 8080)
  FXCLOUD_DATA             data directory (default ./data)
  FXCLOUD_SESSION_TTL      session lifetime in seconds (default 604800 = 7 days, sliding)
  FXCLOUD_SECURE_COOKIE    set Secure on cookies: 1/true/yes/on (behind HTTPS)
  FXCLOUD_MAX_UPLOAD_MB    max upload size in MiB (default 1024)
  FXCLOUD_TRASH_DAYS       days a trashed entry is kept (default 30)
  FXCLOUD_TRASH_SWEEP_SECS trash purge sweep interval in seconds (default 3600)
  FXCLOUD_BACKUP_DIR       database backup directory (default <data>/backups)
  FXCLOUD_BACKUP_SECS      max age of the newest backup in seconds (default 86400 = daily, 0 = at startup only)
  FXCLOUD_BACKUP_KEEP      backup generations to keep (default 14)
  FXCLOUD_SCRUB_SECS       seconds between blob checksum passes (default 604800 = weekly)
  FXCLOUD_ADMIN_EMAIL      recipients of admin mails, comma-separated (off when empty)
  FXCLOUD_SMTP_HOST        SMTP relay for those mails (required with FXCLOUD_ADMIN_EMAIL)
  FXCLOUD_SMTP_PORT        relay port (default 587)
  FXCLOUD_SMTP_USER/_PASS  optional relay credentials
  FXCLOUD_SMTP_TLS         starttls (default) | implicit | none
  FXCLOUD_MAIL_FROM        sender address (default: the SMTP user)
  FXCLOUD_ORIGIN           public origin for passkeys (e.g. https://cloud.example.com)
  RUST_LOG                 log filter (default fxcloud=info)
";

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    // `--version` and `--help` answer before anything starts, so installers
    // can verify a fresh download without opening a port or the database.
    match std::env::args().nth(1).as_deref() {
        Some("--version") | Some("-V") => {
            println!("fxcloud v{}", env!("CARGO_PKG_VERSION"));
            return Ok(());
        }
        Some("--help") | Some("-h") => {
            print!("{HELP}");
            return Ok(());
        }
        Some(arg) => {
            eprintln!("fxcloud: unknown argument {arg:?} (try --help)");
            std::process::exit(2);
        }
        None => {}
    }

    // Structured logging to stdout. Colours for a terminal, plain text
    // for a file or a pipe - a log line an operator can grep must not
    // carry escape codes around its fields.
    tracing_subscriber::fmt()
        .with_ansi(std::io::stdout().is_terminal())
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "fxcloud=info,tower_http=info".into()),
        )
        .init();

    let config = Config::from_env().context("loading configuration")?;
    tracing::info!(?config, "starting fxcloud");

    // Passkeys bind to an exact origin: say up front which one this
    // deployment serves under, so a reverse-proxy surprise is one journal
    // read away instead of a mystery "Invalid request" in the browser.
    match &config.webauthn_origin {
        Some(origin) => tracing::info!(%origin, "passkey origin taken from FXCLOUD_ORIGIN"),
        None => tracing::info!(
            secure_cookie = config.secure_cookie,
            "passkey origin derived from the Host header - set FXCLOUD_ORIGIN when a \
             reverse proxy rewrites it"
        ),
    }
    // Deriving the origin is right for http:// dev mode, but listening
    // beyond loopback without FXCLOUD_ORIGIN is the deployment that
    // silently loses passkeys behind a rewriting proxy - say so at WARN
    // once, at startup (Audit.md F8).
    if config.webauthn_origin.is_none()
        && !matches!(config.bind.as_str(), "127.0.0.1" | "localhost" | "::1")
    {
        tracing::warn!(
            bind = %config.bind,
            "listening beyond loopback with FXCLOUD_ORIGIN unset: the passkey origin \
             follows the Host header and breaks silently behind a rewriting proxy - \
             set FXCLOUD_ORIGIN to the public origin"
        );
    }

    let db = Db::open(&config.db_path()).context("opening database")?;
    tracing::info!(path = %config.db_path().display(), "database ready");

    // Periodically drop expired sessions in the background.
    {
        let db = db.clone();
        tokio::spawn(async move {
            let mut ticker = tokio::time::interval(std::time::Duration::from_secs(3600));
            loop {
                ticker.tick().await;
                if let Err(e) = db.purge_expired_sessions().await {
                    tracing::warn!(error = %e, "session purge failed");
                }
            }
        });
    }

    let state = Arc::new(AppState::new(db, config.clone()));
    // Move blobs from the legacy flat layout into <owner>/<year>/<h1>/<h2>.
    state.files.migrate_flat_blobs().await;
    // Drop temp files of uploads a previous run was killed mid-stream
    // (no request survives this restart, so they can only be garbage).
    state.files.sweep_temps().await;

    // Trash purge: hard-delete trashed entries older than the retention
    // window - once at startup, then on the sweep interval.
    {
        let state = state.clone();
        let days = config.trash_days;
        let secs = config.trash_sweep_secs.max(1);
        tokio::spawn(async move {
            let mut first = true;
            loop {
                if !first {
                    tokio::time::sleep(std::time::Duration::from_secs(secs)).await;
                }
                first = false;
                match state.db.purge_expired_trash(days).await {
                    Ok(blobs) => state.files.delete_blobs(&blobs).await,
                    Err(e) => tracing::warn!(error = %e, "trash purge failed"),
                }
                // The age bound of version retention rides the same cadence
                // (concepts/versioning.md section 5): rows first, their
                // version blobs second, like every other deletion.
                match state.db.sweep_versions().await {
                    Ok(blobs) if !blobs.is_empty() => {
                        state.files.delete_blobs(&blobs).await;
                    }
                    Ok(_) => {}
                    Err(e) => tracing::warn!(error = %e, "version age sweep failed"),
                }
                // Public links whose effective deadline passed (rolling links
                // that went unused, fixed ones that ran out) are dropped on
                // the same cadence (concepts/public_links.md section 3). The
                // lazy per-access check answers 410 in the meantime; this
                // sweep removes the ones nobody visits again.
                if let Err(e) = state.db.sweep_expired_links().await {
                    tracing::warn!(error = %e, "public link sweep failed");
                }
            }
        });
    }
    // Database backups (Audit.md F12): one verified snapshot at startup
    // and one per interval. The database is the one artefact whose loss
    // takes the whole service with it - blobs can be re-sent by whoever
    // sent them, the rows cannot.
    {
        let state = state.clone();
        let dir = config.backup_dir.clone();
        let keep = config.backup_keep;
        let secs = config.backup_secs;
        tokio::spawn(async move {
            loop {
                // The schedule's promise: the newest backup is never
                // older than `secs`. The clock counts from the last
                // backup, not from this start (field report: restarts
                // postponed the "daily" backup indefinitely - and the
                // startup one alone is not what a human means by daily).
                // `secs == 0` keeps exactly the run at startup.
                let due = match backup::newest_age_secs(&dir) {
                    None => true,
                    Some(age) => age >= secs,
                };
                if due {
                    match backup::run_backup(&state.db, &dir, keep).await {
                        Ok(path) => {
                            tracing::info!(backup = %path.display(), "database backup written")
                        }
                        Err(e) => {
                            tracing::warn!(error = %e, "database backup failed");
                            // The admin mail exists for exactly this: a backup
                            // that silently stopped happening is the failure
                            // mode worse than the disk error behind it.
                            if let Some(mailer) = state.mailer.clone() {
                                mailer
                                    .notify(
                                        "database backup failed",
                                        &format!(
                                            "The automatic database backup failed.\n\n\
                                             error: {e}\n\n\
                                             Previous generations are untouched. The failure is in\n\
                                             the journal (\"database backup failed\"); check disk space\n\
                                             and the backup directory before the next run."
                                        ),
                                    )
                                    .await;
                            }
                        }
                    }
                }
                if secs == 0 {
                    return;
                }
                let rest = secs
                    .saturating_sub(backup::newest_age_secs(&dir).unwrap_or(0))
                    .max(1);
                tracing::info!(in_secs = rest, "next database backup");
                tokio::time::sleep(std::time::Duration::from_secs(rest)).await;
            }
        });
    }

    // Blob integrity (migrations/025): one scrub pass at startup and one
    // per interval - every blob re-read and compared with its stored
    // checksum, rows older than the checksums backfilled along the way.
    {
        let state = state.clone();
        let secs = config.scrub_secs;
        tokio::spawn(async move {
            let mut first = true;
            loop {
                if !first {
                    if secs == 0 {
                        return;
                    }
                    tokio::time::sleep(std::time::Duration::from_secs(secs)).await;
                }
                first = false;
                match scrub_pass(&state).await {
                    Ok((checked, damaged)) if !damaged.is_empty() => {
                        tracing::error!(
                            checked,
                            damaged = damaged.len(),
                            "blob scrub found damaged content"
                        );
                        if let Some(mailer) = state.mailer.clone() {
                            let shown = damaged
                                .iter()
                                .take(10)
                                .cloned()
                                .collect::<Vec<_>>()
                                .join(", ");
                            let note = match damaged.len().saturating_sub(10) {
                                0 => String::new(),
                                more => format!(" (and {more} more)"),
                            };
                            let count = damaged.len();
                            mailer
                                .notify(
                                    "integrity: damaged blobs found",
                                    &format!(
                                        "The blob scrub found damaged content.\n\n\
                                         {count} blob(s) failed their checksum: {shown}{note}\n\n\
                                         Each is marked in the API (hash_bad) and wears a warning\n\
                                         badge in web and app. The journal (\"failed its checksum\")\n\
                                         names every one. Restore the bytes from a good copy or\n\
                                         accept the loss - the database itself is unaffected."
                                    ),
                                )
                                .await;
                        }
                    }
                    Ok((checked, _)) => tracing::info!(checked, "blob scrub pass clean"),
                    Err(e) => tracing::warn!(error = %e, "blob scrub pass failed"),
                }
            }
        });
    }
    let app = web::build_router(state);

    let addr = format!("{}:{}", config.bind, config.port);
    let listener = tokio::net::TcpListener::bind(&addr)
        .await
        .with_context(|| format!("binding to {addr}"))?;
    tracing::info!("listening on http://{addr}");

    // ConnectInfo feeds the authentication limiter the socket peer (F1):
    // without it the address extractor would fail on every gated request.
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
    .context("server error")?;
    Ok(())
}

/// One blob-integrity pass: walk every file row, re-read its blob and
/// compare with the stored checksum - backfilling rows that predate the
/// checksum feature (migrations/025). Returns `(checked, damaged)` with
/// one label per damaged blob; a damaged blob is logged loudly and
/// marked on its row (`hash_bad`). Every step is failure-tolerant: a
/// missing blob is not a checksum verdict (the row's problem is bigger),
/// and one row's error never ends the pass.
async fn scrub_pass(state: &AppState) -> anyhow::Result<(usize, Vec<String>)> {
    use crate::models::BlobRef;

    let entries = state
        .db
        .scrub_candidates()
        .await
        .map_err(|e| anyhow::anyhow!("scrub candidates: {e}"))?;
    let mut checked = 0usize;
    let mut damaged: Vec<String> = Vec::new();
    for chunk in entries.chunks(64) {
        let work: Vec<(i64, Option<String>, std::path::PathBuf, std::path::PathBuf)> = chunk
            .iter()
            .map(|e| {
                (
                    e.id,
                    e.content_hash.clone(),
                    state.files.blob_path(BlobRef::from(e)),
                    state.files.legacy_blob_path(e.id),
                )
            })
            .collect();
        let hashes = tokio::task::spawn_blocking(move || {
            work.into_iter()
                .map(|(id, recorded, path, legacy)| {
                    let computed = std::fs::File::open(&path)
                        .or_else(|_| std::fs::File::open(&legacy))
                        .ok()
                        .and_then(|mut f| crate::files::sha256_hex(&mut f).ok());
                    (id, recorded, computed)
                })
                .collect::<Vec<_>>()
        })
        .await?;
        for (id, recorded, computed) in hashes {
            let Some(computed) = computed else {
                continue;
            };
            // Compare-and-set on the recorded checksum: a save racing the
            // scrub (new bytes, new hash) is never marked damaged by a
            // comparison against the old ones.
            let bad = state
                .db
                .scrub_record(id, recorded, computed)
                .await
                .map_err(|e| anyhow::anyhow!("scrub record: {e}"))?;
            checked += 1;
            if bad {
                tracing::error!(
                    file_id = id,
                    "blob failed its checksum - content is damaged"
                );
                damaged.push(format!("file {id}"));
            }
        }
    }
    // Version-history blobs are bytes like any other and rot the same way
    // (migrations/026): same pass, same verdict bookkeeping.
    let versions = state
        .db
        .version_scrub_candidates()
        .await
        .map_err(|e| anyhow::anyhow!("version scrub candidates: {e}"))?;
    for chunk in versions.chunks(64) {
        let work: Vec<(i64, Option<String>, std::path::PathBuf)> = chunk
            .iter()
            .map(|(id, file_id, key, recorded)| {
                (
                    *id,
                    recorded.clone(),
                    state.files.blob_path(BlobRef::Version {
                        file_id: *file_id,
                        version_key: key.clone(),
                    }),
                )
            })
            .collect();
        let hashes = tokio::task::spawn_blocking(move || {
            work.into_iter()
                .map(|(id, recorded, path)| {
                    let computed = std::fs::File::open(&path)
                        .ok()
                        .and_then(|mut f| crate::files::sha256_hex(&mut f).ok());
                    (id, recorded, computed)
                })
                .collect::<Vec<_>>()
        })
        .await?;
        for (id, recorded, computed) in hashes {
            let Some(computed) = computed else {
                continue;
            };
            let bad = state
                .db
                .version_scrub_record(id, recorded, computed)
                .await
                .map_err(|e| anyhow::anyhow!("version scrub record: {e}"))?;
            checked += 1;
            if bad {
                tracing::error!(
                    version_id = id,
                    "version blob failed its checksum - content is damaged"
                );
                damaged.push(format!("version {id}"));
            }
        }
    }
    Ok((checked, damaged))
}
