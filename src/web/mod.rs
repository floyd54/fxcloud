pub mod routes;
pub mod state;
pub mod ui;

use std::time::Duration;

use axum::extract::{DefaultBodyLimit, Request, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::middleware::Next;
use axum::response::Response;
use axum::routing::{any, delete, get, post, put};
use axum::Router;
use tower_http::classify::ServerErrorsFailureClass;
use tower_http::compression::CompressionLayer;
use tower_http::trace::TraceLayer;

use self::state::SharedState;
use crate::auth::token_from_cookie_header;

/// The app-wide Content-Security-Policy (Audit.md F2).
///
/// The pages are self-contained - every script and stylesheet is an embedded
/// asset - so `default-src 'self'` already covers most of the surface:
///
/// * `script-src 'self' 'wasm-unsafe-eval'` - the only scripts are the
///   embedded ones. `'wasm-unsafe-eval'` is not a hole for JS; it exists
///   solely because the client-side Argon2id runs through
///   `hashwasm-argon2.js`, and WebAssembly compilation is gated on this
///   token (browsers that predate it ignore it *and* gate WASM on
///   `'unsafe-eval'` instead - both are 2022-2023 engines, older than the
///   WebCrypto/WebAuthn floor the app has anyway).
/// * `style-src 'self' 'unsafe-inline'` - the HTML carries static `style=`
///   attributes; JS writes element styles through the CSSOM, which CSP does
///   not gate.
/// * `img-src`/`media-src`/`frame-src` need `blob:` for the decrypt-and-blob
///   preview flow and `https:` so Markdown previews may reference external
///   images (the renderer already restricts URLs to `http(s)`, `/`, `#`).
/// * `frame-ancestors 'none'` - nothing may embed the app itself (the
///   sandboxed *preview* frames embed the other direction and keep the
///   route's own `sandbox` CSP; this layer never overwrites a header a route
///   set itself).
/// * `connect-src 'self'` - an injected script, however it got there, cannot
///   call home.
const CSP: HeaderValue = HeaderValue::from_static(concat!(
    "default-src 'self'; ",
    "script-src 'self' 'wasm-unsafe-eval'; ",
    "style-src 'self' 'unsafe-inline'; ",
    "img-src 'self' data: blob: https:; ",
    "media-src 'self' blob:; ",
    "frame-src 'self' blob:; ",
    "connect-src 'self'; ",
    "frame-ancestors 'none'; ",
    "base-uri 'self'; ",
    "form-action 'self'; ",
    "object-src 'none'"
));

/// The policy every response gets unless the route set its own.
///
/// With office editing configured (concepts/office.md section 7) exactly two
/// directives gain the engine's origin: `frame-src`, because the editor
/// lives in an iframe on that origin, and `form-action`, because the
/// official WOPI host page posts its `access_token` cross-origin into that
/// same iframe (the `form` embed flow). `script-src` stays untouched - the
/// overlay never loads engine JavaScript into the app's own origin; the
/// engine page inside the iframe runs under *its* policy. Unconfigured
/// deployments get the byte-for-byte static `CSP` above (decision 3), which
/// the suite pins.
fn csp_for(config: &crate::config::Config) -> HeaderValue {
    let Some(origin) = config.office_origin.as_deref() else {
        return CSP.clone();
    };
    let text = CSP
        .to_str()
        .unwrap_or_default()
        .replace(
            "frame-src 'self' blob:; ",
            &format!("frame-src 'self' blob: {origin}; "),
        )
        .replace(
            "form-action 'self'; ",
            &format!("form-action 'self' {origin}; "),
        );
    // The origin was validated as `scheme://host[:port]` at config load,
    // so this cannot produce an unparseable header; the fallback keeps the
    // baseline policy rather than dropping it.
    HeaderValue::from_str(&text).unwrap_or_else(|_| CSP.clone())
}

/// Attach the baseline security headers to every response (Audit.md F2).
///
/// Each header is only added when the route has not set one itself: the
/// preview route answers with `Content-Security-Policy: sandbox` on purpose
/// and must keep exactly that, and the download route already sends its own
/// `nosniff`. HSTS rides along when the deployment declares HTTPS via
/// `FXCLOUD_SECURE_COOKIE` (the same knob that sets the cookie's Secure
/// attribute), so plain-HTTP installs are not affected.
async fn security_headers(
    State(state): State<SharedState>,
    request: Request,
    next: Next,
) -> Response {
    let mut response = next.run(request).await;
    {
        let h = response.headers_mut();
        h.entry(header::X_CONTENT_TYPE_OPTIONS)
            .or_insert(HeaderValue::from_static("nosniff"));
        // SAMEORIGIN, not DENY: the app embeds its own previews (PDF and HTML
        // render in an iframe pointing back at this origin).
        h.entry(header::X_FRAME_OPTIONS)
            .or_insert(HeaderValue::from_static("SAMEORIGIN"));
        h.entry(header::REFERRER_POLICY)
            .or_insert(HeaderValue::from_static("same-origin"));
        h.entry(header::CONTENT_SECURITY_POLICY)
            .or_insert(csp_for(&state.config));
        if state.config.secure_cookie {
            h.entry(header::STRICT_TRANSPORT_SECURITY)
                .or_insert(HeaderValue::from_static("max-age=15552000"));
        }
    }
    response
}

/// Slide a session's expiry forward while it is in use (Audit.md F4).
///
/// Every API request carrying a session cookie passes here; the write
/// itself sits behind `session_touch`'s `WHERE`, so a session used
/// within its renewal window costs one indexed statement that matches
/// no row, and one that is due moves its window exactly once. A failed
/// renewal is logged and otherwise ignored: a request should not fail
/// because the expiry column could not move.
async fn sliding_renewal(
    State(state): State<SharedState>,
    request: Request,
    next: Next,
) -> Response {
    if let Some(token) = token_from_cookie_header(
        request
            .headers()
            .get(header::COOKIE)
            .and_then(|v| v.to_str().ok()),
    ) {
        if let Err(e) = state
            .db
            .session_touch(token, state.config.session_ttl)
            .await
        {
            tracing::warn!(error = %e, "session renewal failed");
        }
    }
    next.run(request).await
}

/// Build the complete application router.
/// One line per sharing act - the grant side of the public-link access
/// log (public_links.md section 8.9's discipline: ids and outcomes,
/// never secrets): who granted what to whom, and when (the subscriber
/// stamps the line). The operator correlates this with the access log
/// to see the full chain: granted here, touched there.
pub(crate) fn log_share_event(
    kind: &str,
    actor: i64,
    item: Option<i64>,
    grantee: &str,
    id: Option<i64>,
    perms: Option<i64>,
) {
    tracing::info!(
        target: "fxcloud::share",
        kind = kind,
        actor = actor,
        item = item,
        grantee = grantee,
        id = id,
        perms = perms,
        "share event"
    );
}

pub fn build_router(state: SharedState) -> Router {
    // Uploads arrive as multipart; lift axum's 2 MB default body limit so large
    // files don't get truncated mid-stream (which surfaces as a confusing
    // multipart parse error). Configurable via FXCLOUD_MAX_UPLOAD_MB. The
    // per-file limit is enforced by the write paths themselves while they
    // count into the temp file (S1) - the layer only needs headroom for the
    // multipart framing around a maximal file, and its own rejection stays a
    // 413 either way.
    let max_upload = state.config.max_upload_bytes;
    let max_body = max_upload.saturating_add(64 * 1024);

    let api = Router::new()
        // Auth
        .route("/register", post(routes::auth::register))
        .route("/login", post(routes::auth::login))
        // The deployment's login notice (concepts/android.md, login
        // banner): open on purpose - both login forms ask for it
        // before a session exists.
        .route("/login-banner", get(routes::auth::login_banner))
        .route("/version", get(routes::meta::version))
        .route("/logout", post(routes::auth::logout))
        .route("/me", get(routes::auth::me))
        .route("/me", put(routes::auth::update_me))
        .route("/me/password", put(routes::auth::change_password))
        .route("/me/email", put(routes::auth::set_email))
        .route("/me/email/resend", post(routes::auth::resend_email))
        .route("/verify-email", post(routes::auth::verify_email))
        .route("/forgot", post(routes::auth::forgot))
        .route("/feedback", post(routes::auth::feedback))
        .route("/reset/keys", post(routes::auth::reset_keys))
        .route("/reset", post(routes::auth::reset_password))
        .route(
            "/me/sessions",
            get(routes::auth::list_sessions).delete(routes::auth::revoke_other_sessions),
        )
        .route(
            "/me/sessions/{sid}",
            axum::routing::delete(routes::auth::revoke_session),
        )
        // Account discovery for the share dialog
        .route("/users", get(routes::auth::list_users))
        // Files
        .route("/files", get(routes::files::list))
        // concepts/search.md: filenames and plaintext full-text across
        // every readable root, under the documented caps.
        .route("/search", get(routes::search::search))
        // The client's index build and its encrypted home (section 12).
        .route("/search/tree", get(routes::search::tree))
        .route("/search/index", get(routes::search::index_get))
        .route("/search/index", put(routes::search::index_put))
        .route("/files/folder", post(routes::files::create_folder))
        .route("/files/file", post(routes::files::create_file))
        .route("/files/taken", post(routes::files::taken))
        .route("/files/folder/ensure", post(routes::files::ensure_folder))
        .route("/files/upload", post(routes::files::upload))
        .route("/files/download", get(routes::files::download))
        .route("/files/preview", get(routes::files::preview))
        .route("/files/thumb", get(routes::files::thumb))
        .route("/files/content", put(routes::files::save_content))
        .route("/files/rename", post(routes::files::rename))
        .route("/files/delete", post(routes::files::delete))
        .route("/files/move", post(routes::files::move_entry))
        .route("/files/copy", post(routes::files::copy_entry))
        // Batch operations over a multi-selection
        .route("/files/batch/delete", post(routes::files::batch_delete))
        .route("/files/batch/move", post(routes::files::batch_move))
        .route("/files/batch/copy", post(routes::files::batch_copy))
        // ZIP download of a selection (prepare, then fetch with the token)
        .route("/files/zip", post(routes::files::prepare_zip))
        .route("/files/zip", get(routes::files::zip_download))
        .route("/files/breadcrumb", get(routes::files::breadcrumb))
        .route("/files/info", get(routes::files::info))
        // Trash bin: listing, restore, permanent delete, empty
        .route("/files/trash", get(routes::files::trash_list))
        .route("/files/trash/restore", post(routes::files::trash_restore))
        .route("/files/trash/purge", post(routes::files::trash_purge))
        .route("/files/trash/empty", post(routes::files::trash_empty))
        // Version history: list and stream one version (READ), exchange
        // restore and drop one row (UPDATE).
        .route("/files/versions", get(routes::files::versions_list))
        .route(
            "/files/version/download",
            get(routes::files::version_download),
        )
        .route(
            "/files/version/restore",
            post(routes::files::version_restore),
        )
        .route("/files/version", delete(routes::files::version_delete))
        // Store a key record without touching bytes (folders on first
        // encrypted write, re-binding after a move, share-time migration).
        .route("/files/key", put(routes::files::put_key));
    // Policy: a folder that demands the key for new writes below it
    // (the phase4 write zone, ENCRYPTION.md 12).
    let api = api.route("/files/zone", put(routes::files::put_enc_zone));
    let api = api.route("/files/nameenc", put(routes::files::put_name_enc));
    // Sharing
    let api = api
        .route("/shares", post(routes::shares::create))
        .route("/shares/batch", post(routes::shares::create_batch))
        .route("/shares/outgoing", get(routes::shares::outgoing))
        .route("/shares/incoming", get(routes::shares::incoming))
        .route(
            "/shares/{id}",
            axum::routing::delete(routes::shares::revoke).put(routes::shares::put_envelope),
        );

    // Public links, owner side (concepts/public_links.md section 7): mint,
    // overview, revoke. Every handler takes `AuthUser`, so these are the
    // *owner's* links only - the visitor surface lives under /api/public.
    let api = api
        .route(
            "/links",
            post(routes::links::create).get(routes::links::list),
        )
        .route("/links/{id}", axum::routing::delete(routes::links::revoke))
        // The password door from the owner's side (section 14).
        .route(
            "/links/{id}",
            axum::routing::put(routes::links::set_password),
        );

    // Public links, visitor side (section 7): no session, no cookie - the
    // bearer token *is* the credential, so `AuthUser` never appears here.
    // The per-IP miss/hit/upload budgets in state.rs gate every one of them.
    let api = api
        .route("/public/{token}/meta", get(routes::public::meta))
        // The password door (public_links.md section 14).
        .route("/public/{token}/unlock", post(routes::public::unlock))
        .route("/public/{token}/list", get(routes::public::list))
        .route("/public/{token}/download", get(routes::public::download))
        .route("/public/{token}/upload", post(routes::public::upload))
        .route(
            "/public/{token}/entry",
            axum::routing::delete(routes::public::delete_entry),
        );

    // Client-side encryption key material (ENCRYPTION.md section 6).
    // `/keys/me` is static, so it wins over `/keys/{username}` on that one
    // path; every other username falls through to the parameterised route.
    let api = api
        .route("/keys/setup", post(routes::keys::setup))
        .route("/keys/me", get(routes::keys::get_me))
        .route("/keys/me", put(routes::keys::put_me))
        // Issue a new recovery key (ENCRYPTION.md 5.7, phase 4).
        .route("/keys/recovery", put(routes::keys::put_recovery))
        .route("/keys/{username}", get(routes::keys::get_public));

    // User administration. Every handler takes the `AdminUser` extractor, so
    // a signed-in account without the administrator flag is rejected with 403
    // before any of this logic runs.
    let api = api
        .route("/admin/users", get(routes::admin::list_users))
        .route("/admin/users/{id}", put(routes::admin::update_user))
        // The GDPR erasure (concepts/android.md, account erasure).
        .route("/admin/users/{id}", delete(routes::admin::delete_user))
        .route(
            "/admin/users/{id}/password",
            post(routes::admin::reset_password),
        )
        // Group administration (concepts/groups.md section 6): same `AdminUser`
        // gate - creating groups, editing memberships, setting the budgets.
        .route("/admin/groups", get(routes::admin::list_groups))
        .route("/admin/groups", post(routes::admin::create_group))
        .route("/admin/groups/{id}", put(routes::admin::update_group))
        .route("/admin/groups/{id}", delete(routes::admin::delete_group))
        .route(
            "/admin/groups/{id}/members",
            post(routes::admin::add_group_member),
        )
        .route(
            "/admin/groups/{id}/members/{uid}",
            put(routes::admin::set_group_member_role),
        )
        .route(
            "/admin/groups/{id}/members/{uid}",
            delete(routes::admin::remove_group_member),
        );

    // Groups from the member's side (concepts/groups.md sections 4-5): their
    // own groups for the root badge and the group-folder bootstrap, their key
    // envelopes, and the manager's pending list plus distribution endpoint.
    let api = api
        .route("/groups", get(routes::groups::list_my))
        .route("/groups/keys", get(routes::groups::my_envelopes))
        .route(
            "/groups/{id}/keys/pending",
            get(routes::groups::keys_pending),
        )
        .route("/groups/{id}/keys", post(routes::groups::distribute_key));

    // Office integration (concepts/office.md): the editor-session mint.
    // Registered only when an engine is configured - feature off means no
    // office route exists at all (decision 3), which the suite pins.
    let api = if state.config.office_url.is_some() {
        api.route("/office/start", post(routes::office::start))
            // The encrypted-row hand-over (concepts/office.md section 16):
            // the browser's decrypted source in, the engine's saves out for
            // the browser to re-encrypt, and the plaintext's farewell.
            .route("/office/enc-source", post(routes::office::enc_source))
            .route("/office/enc-result", get(routes::office::enc_result))
            .route("/office/enc-close", post(routes::office::enc_close))
    } else {
        api
    };

    // Passkeys (WebAuthn): ceremony endpoints for adding a device and for
    // signing in, plus the device list the settings dialog manages. The
    // register pair and `/me/passkeys` take the `AuthUser` extractor; the
    // login pair is deliberately public, like `/login`.
    let api = api
        .route(
            "/passkeys/register/start",
            post(routes::passkeys::register_start),
        )
        .route(
            "/passkeys/register/finish",
            post(routes::passkeys::register_finish),
        )
        .route("/passkeys/login/start", post(routes::passkeys::login_start))
        .route(
            "/passkeys/login/finish",
            post(routes::passkeys::login_finish),
        )
        .route("/me/passkeys", get(routes::passkeys::list))
        .route(
            "/me/passkeys/{id}",
            axum::routing::patch(routes::passkeys::rename),
        )
        .route(
            "/me/passkeys/{id}",
            axum::routing::delete(routes::passkeys::remove),
        )
        // Sliding session renewal rides only the API: WebDAV
        // authenticates with Basic per request and the UI assets are not
        // sessions' business.
        .layer(axum::middleware::from_fn_with_state(
            state.clone(),
            sliding_renewal,
        ));

    let mut router = Router::new()
        // UI pages & embedded assets
        .route("/", get(ui::index))
        .route("/login", get(ui::login_page))
        .route(
            "/verify-email",
            get(ui::verify_email_page).post(ui::verify_email_submit),
        )
        .route("/reset", get(ui::reset_page))
        // The user guide, in the reader's language (no session needed:
        // documentation a locked-out reader can still reach).
        .route("/help", get(ui::help_page))
        .route("/sw.js", get(ui::service_worker))
        .route("/manifest.webmanifest", get(ui::manifest))
        // The passkey app's trust file (concepts/android.md): read
        // from the data dir, never embedded - only a deployment
        // knows its own package and certificates.
        .route("/.well-known/assetlinks.json", get(ui::assetlinks))
        .route("/assets/{*path}", get(ui::asset))
        // Public-link visitor page: the embedded shell (public.rs) that the
        // /api/public/* routes then fill in. No session, no redirect.
        .route("/s/{token}", get(routes::public::visitor_page))
        // WebDAV endpoint (all methods; dispatched by HTTP verb inside)
        .route("/dav", any(crate::webdav::dispatch))
        .route("/dav/", any(crate::webdav::dispatch))
        .route("/dav/{*path}", any(crate::webdav::dispatch))
        .nest("/api", api);

    // The WOPI host itself (concepts/office.md section 5): what the engine
    // container calls server-side. Registered only when FXCLOUD_OFFICE_URL
    // is set - feature off means these paths do not exist (decision 3), and
    // the suite pins that both content spellings exist when they do:
    // `/content` (MS spec) and `/contents` (Collabora - measured in the
    // spike, section 11). GetFile reads, CheckFileInfo describes, and
    // PutFile (POST or PUT, on the file path or the content path) saves.
    if state.config.office_url.is_some() {
        router = router
            .route(
                "/wopi/files/{id}",
                get(routes::office::checkfileinfo)
                    .put(routes::office::putfile)
                    .post(routes::office::putfile),
            )
            .route("/wopi/files/{id}/content", get(routes::office::getfile))
            .route(
                "/wopi/files/{id}/contents",
                get(routes::office::getfile)
                    .put(routes::office::putfile)
                    .post(routes::office::putfile),
            );
    }

    router
        .layer(DefaultBodyLimit::max(max_body))
        .layer(CompressionLayer::new())
        // Baseline security headers on every response, outermost so nothing
        // downstream can drop them (Audit.md F2).
        .layer(axum::middleware::from_fn_with_state(
            state.clone(),
            security_headers,
        ))
        .layer(TraceLayer::new_for_http().on_failure(
            |failure: ServerErrorsFailureClass, latency: Duration, _span: &tracing::Span| {
                // A full storage quota is a client-side condition — the
                // uploader simply ran out of room — so its 507 is reported at
                // warn instead of error; a journal full of rejections stays
                // readable. Genuine server faults (including the bare 500s
                // from webdav.rs::internal(), which log nothing of their own)
                // keep the default error level.
                let quota_rejected = matches!(
                    &failure,
                    ServerErrorsFailureClass::StatusCode(code)
                        if *code == StatusCode::INSUFFICIENT_STORAGE
                );
                if quota_rejected {
                    tracing::warn!(classification = %failure, ?latency, "response rejected");
                } else {
                    tracing::error!(classification = %failure, ?latency, "response failed");
                }
            },
        ))
        .with_state(state)
}
