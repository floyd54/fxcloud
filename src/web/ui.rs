use axum::extract::{Path as AxumPath, Query, State};
use axum::http::header;
use axum::response::{IntoResponse, Redirect, Response};
use rust_embed::RustEmbed;
use serde::Deserialize;

use crate::auth::token_from_cookie_header;
use crate::error::AppError;
use crate::web::state::SharedState;

/// Release version shown in the UI, taken from `Cargo.toml` at build time so
/// the badge next to the logo always matches the binary (and the git tag).
const VERSION: &str = concat!("v", env!("CARGO_PKG_VERSION"));

/// Frontend assets compiled into the binary at build time.
#[derive(RustEmbed)]
#[folder = "frontend/"]
struct Assets;

/// Whether the request carries a live session for an **active** account.
///
/// A deactivated user is treated as logged out so their browser lands on
/// `/login` instead of the app shell (whose API calls would all 401 anyway).
async fn is_logged_in(state: &SharedState, headers: &header::HeaderMap) -> bool {
    let Some(token) =
        token_from_cookie_header(headers.get(header::COOKIE).and_then(|v| v.to_str().ok()))
    else {
        return false;
    };
    let Ok(Some(user_id)) = state.db.session_user_id(token).await else {
        return false;
    };
    matches!(
        state.db.find_user_by_id(user_id).await,
        Ok(Some(user)) if user.is_active
    )
}

/// The login page's banner element, built server-side: empty text
/// renders nothing at all (no stray box), and the operator's text is
/// HTML-escaped - it is configuration, not markup.
fn banner_html(banner: &str) -> String {
    if banner.is_empty() {
        return String::new();
    }
    let mut out = String::with_capacity(banner.len() + 40);
    out.push_str("<div class=\"server-banner\">");
    for c in banner.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(c),
        }
    }
    out.push_str("</div>");
    out
}

/// GET / – the file explorer app. Redirects to /login when unauthenticated.
pub async fn index(
    State(state): State<SharedState>,
    headers: header::HeaderMap,
) -> Result<Response, AppError> {
    if !is_logged_in(&state, &headers).await {
        return Ok(Redirect::to("/login").into_response());
    }
    serve_asset(
        "index.html",
        state.config.office_url.as_deref().unwrap_or(""),
        "",
    )
}

/// GET /login – the login/register page. Sends authenticated users home.
pub async fn login_page(
    State(state): State<SharedState>,
    headers: header::HeaderMap,
    Query(params): Query<LangQuery>,
) -> Result<Response, AppError> {
    if is_logged_in(&state, &headers).await {
        return Ok(Redirect::to("/").into_response());
    }
    let banner = banner_for_request(&state.config, params.lang.as_deref(), &headers);
    serve_asset("login.html", "", &banner)
}

/// Query of a page that can be asked for its language (?lang=).
#[derive(Deserialize)]
pub struct LangQuery {
    pub lang: Option<String>,
}

/// The languages the server knows for a reader: exactly the list the
/// dictionaries register in i18n.js (TRANSLATING.md) - a new language
/// joins both or its cookie is silently ignored here.
pub const UI_LANGS: &[&str] = &["en", "de", "tlh", "fr", "it", "es"];

/// The language cookie the UI writes on every apply (`i18n.js`), so the
/// server can serve the guide in the language the reader is already
/// using without any script on the page itself.
fn lang_cookie(headers: &header::HeaderMap) -> Option<String> {
    let raw = headers.get(header::COOKIE)?.to_str().ok()?;
    raw.split(';').find_map(|pair| {
        pair.trim()
            .strip_prefix("fxcloud_lang=")
            .map(|v| v.to_string())
            .filter(|v| UI_LANGS.contains(&v.as_str()))
    })
}

/// The language for a request: an explicit whitelisted `?lang=` wins,
/// then the UI's cookie, then English - the same chain i18n.js
/// `detect()` walks on the client, so a banner and the page around it
/// open in the same language.
pub fn resolve_lang(query_lang: Option<&str>, headers: &header::HeaderMap) -> String {
    query_lang
        .filter(|l| UI_LANGS.contains(l))
        .map(|l| l.to_string())
        .or_else(|| lang_cookie(headers))
        .unwrap_or_else(|| "en".to_string())
}

/// The login banner for this request: the language resolved the way
/// the UI resolves it, then the per-language override the deployment
/// set (`FXCLOUD_LOGIN_BANNER_<LANG>`), else the base notice.
pub fn banner_for_request(
    config: &crate::config::Config,
    query_lang: Option<&str>,
    headers: &header::HeaderMap,
) -> String {
    let lang = resolve_lang(query_lang, headers);
    config
        .login_banner_i18n
        .get(&lang)
        .map(String::as_str)
        .unwrap_or(&config.login_banner)
        .to_string()
}

/// GET /help - the user guide as a static page, in the reader's language.
///
/// `?lang=` wins and is remembered in the same cookie the UI writes;
/// without either the English source serves (the guide's default and the
/// UI's). Deliberately no login gate: the guide is documentation, and a
/// reader who cannot get into the app is exactly who needs
/// troubleshooting.
pub async fn help_page(
    headers: header::HeaderMap,
    Query(params): Query<LangQuery>,
) -> Result<Response, AppError> {
    let chosen = params
        .lang
        .as_deref()
        .filter(|l| UI_LANGS.contains(l))
        .map(|l| l.to_string());
    let lang = chosen
        .clone()
        .or_else(|| lang_cookie(&headers))
        .unwrap_or_else(|| "en".to_string());
    let mut response = match serve_asset(&format!("assets/help-{lang}.html"), "", "") {
        Ok(r) => r,
        // A language whose guide is not translated yet gets the
        // English source rather than a 404: gen-help.js writes one
        // help page per USERGUIDE.<lang>.md that exists.
        Err(_) if lang != "en" => serve_asset("assets/help-en.html", "", "")?,
        Err(e) => return Err(e),
    };
    if let Some(wanted) = chosen {
        // Remember the choice the way the UI remembers its switcher.
        let cookie = format!("fxcloud_lang={wanted}; Path=/; Max-Age=31536000; SameSite=Lax");
        if let Ok(value) = cookie.parse() {
            response.headers_mut().append(header::SET_COOKIE, value);
        }
    }
    Ok(response)
}

/// GET /assets/{*path} – serve a static asset with sensible caching.
pub async fn asset(AxumPath(path): AxumPath<String>) -> Result<Response, AppError> {
    serve_asset(&format!("assets/{path}"), "", "")
}

/// GET /sw.js – the service worker (PWA install). Must live at the root so
/// its default scope is the whole origin, and mime_guess answers
/// `text/javascript`, which browsers require to accept a worker at all.
pub async fn service_worker() -> Result<Response, AppError> {
    serve_asset("sw.js", "", "")
}

/// GET /manifest.webmanifest – the PWA manifest (installability: name,
/// icons, start_url, display). mime_guess maps `.webmanifest` to
/// `application/manifest+json`, the type install prompts expect.
pub async fn manifest() -> Result<Response, AppError> {
    serve_asset("manifest.webmanifest", "", "")
}

/// GET /.well-known/assetlinks.json - the Digital Asset Links file
/// Google Password Manager reads before it offers this app a passkey
/// prompt (concepts/android.md, passkey login). It is
/// deployment-specific (package + signing certificates), so it is
/// never embedded: drop the file next to the database and this serves
/// it; without one the route answers like any unknown path.
pub async fn assetlinks(State(state): State<SharedState>) -> Result<Response, AppError> {
    let path = state.config.data_dir.join("assetlinks.json");
    let bytes = tokio::fs::read(&path)
        .await
        .map_err(|_| AppError::NotFound)?;
    Ok(([(header::CONTENT_TYPE, "application/json")], bytes).into_response())
}

/// Serve an embedded asset, filling the server-side template slots.
///
/// `office` is the engine base URL when office editing is configured and
/// the empty string otherwise: `index.html` parks it in a `data-office`
/// attribute, so the UI knows whether to offer the office editor at all
/// without an extra round trip (concepts/office.md section 5 - with the
/// feature off the attribute stays empty and nothing in the frontend
/// changes, decision 3).
fn serve_asset(path: &str, office: &str, banner: &str) -> Result<Response, AppError> {
    let Some(file) = Assets::get(path) else {
        return Err(AppError::NotFound);
    };
    let mime = mime_guess::from_path(path)
        .first_or_octet_stream()
        .to_string();

    let cache = if path == "index.html" || path == "login.html" {
        "no-cache"
    } else {
        // No fingerprinting yet, so never let browsers sit on stale JS/CSS:
        // `no-cache` forces a revalidation on every load (the assets are tiny).
        "no-cache"
    };

    let mut data = file.data.into_owned();
    if path.ends_with(".html") {
        // Server-side template slots: the version badge next to the logo is
        // filled in from Cargo.toml, so display and release tag stay in step.
        let html = String::from_utf8_lossy(&data)
            .replace("{{version}}", VERSION)
            .replace("{{office}}", office)
            .replace("{{banner}}", &banner_html(banner));
        data = html.into_bytes();
    }

    Ok((
        [
            (header::CONTENT_TYPE, mime),
            (header::CACHE_CONTROL, cache.to_string()),
        ],
        data,
    )
        .into_response())
}

#[cfg(test)]
mod banner_tests {
    use super::banner_html;

    #[test]
    fn empty_banner_renders_nothing() {
        assert_eq!(banner_html(""), "");
    }

    #[test]
    fn the_text_is_html_escaped() {
        assert_eq!(
            banner_html("A <b> & \"c\""),
            "<div class=\"server-banner\">A &lt;b&gt; &amp; &quot;c&quot;</div>"
        );
    }

    #[test]
    fn plain_text_keeps_its_words() {
        let html = banner_html("Demonstrations-Server: Daten werden gelöscht.");
        assert!(html.starts_with("<div class=\"server-banner\">Demonstrations"));
        assert!(html.ends_with("</div>"));
    }
}
