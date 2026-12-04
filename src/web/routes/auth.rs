use axum::extract::{ConnectInfo, Path, Query, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::{json, Value};
use std::net::SocketAddr;

use crate::auth::{
    hash_password, token_from_cookie_header, verify_password, AuthUser, SESSION_COOKIE,
};
use crate::db::session::cap_user_agent;
use crate::error::AppError;
use crate::models::{
    ChangePasswordRequest, FeedbackRequest, ForgotRequest, LoginRequest, RegisterRequest,
    ResetRequest, SetEmailRequest, TokenRequest, UpdateMeRequest, User, UserOption,
};
use crate::web::state::SharedState;
use crate::web::ui::{banner_for_request, LangQuery};

/// A real Argon2id hash of a fixed string, spent when the username does
/// not exist: the unknown-name path pays the same verification a wrong
/// password pays, so the 401 cannot be timed apart (Audit.md F10).
const TIMING_DUMMY_HASH: &str = "$argon2id$v=19$m=65536,t=3,p=1$8Pa3X/ngnnZKHQP/5RfLdQ$GgZVc0IitKqwalDn80Etujcs662LX4gO7J53AUjVrM4";

/// Build the session cookie set on successful login (password or passkey)
/// and registration.
pub(super) fn session_cookie(token: &str, max_age: i64, secure: bool) -> String {
    // HttpOnly + SameSite=Lax gives solid CSRF basics; `Secure` is appended when
    // serving over HTTPS (enabled via FXCLOUD_SECURE_COOKIE).
    let secure_attr = if secure { "; Secure" } else { "" };
    format!(
        "{SESSION_COOKIE}={token}; HttpOnly; SameSite=Lax; Path=/; Max-Age={max_age}{secure_attr}"
    )
}

/// Build the cookie that clears the session on logout.
fn clear_cookie() -> String {
    format!("{SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0")
}

/// POST /api/register – create a new user.
///
/// The account is created **inactive** (the very first one on a fresh instance
/// excepted) and gets no session: it must be activated in the database first,
/// which is reported back with `pending_activation`. Only an already-usable
/// account signs in directly.
pub async fn register(
    State(state): State<SharedState>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(req): Json<RegisterRequest>,
) -> Result<Response, AppError> {
    let username = req.username.trim().to_lowercase();
    if username.is_empty() || username.len() < 3 {
        return Err(AppError::BadRequest(
            "username must be at least 3 characters".into(),
        ));
    }
    if req.password.len() < 8 {
        return Err(AppError::BadRequest(
            "password must be at least 8 characters".into(),
        ));
    }
    // Spend the source budget before the hash: the hash is what the
    // budget exists for, and a taken name runs it all the same (F1).
    state.register_take(&addr.ip().to_string())?;

    let display_name = req
        .display_name
        .filter(|d| !d.trim().is_empty())
        .unwrap_or_else(|| req.username.trim().to_string());

    let hash = hash_password(&req.password)?;
    let user = state.db.create_user(username, hash, display_name).await?;

    // The recovery mailbox (optional at sign-up): stored unverified and
    // proven by a mailed link - until then it is decoration, trusted
    // with nothing (migration 027).
    let user = match req.email.filter(|e| !e.trim().is_empty()) {
        Some(email) => {
            let email = normalize_email(&email)?;
            let updated = state.db.set_email(user.id, email).await?;
            if let Err(e) = send_verification(&state, &updated).await {
                tracing::warn!(error = %e, user = %updated.username, "verification mail not sent");
            }
            updated
        }
        None => user,
    };

    if !user.is_active {
        // No cookie: an inactive account cannot be used yet. And the
        // admin hears about it: the account cannot be used before
        // somebody activates it, so silence here is the difference
        // between "a tester" and "a tester who waits" (src/mailer.rs).
        if let Some(mailer) = state.mailer.clone() {
            let name = user.username.clone();
            let display = user.display_name.clone();
            let source = addr.ip().to_string();
            let now = chrono::Utc::now().format("%Y-%m-%d %H:%M UTC").to_string();
            tokio::spawn(async move {
                mailer
                    .notify(
                        &format!("new account awaits activation: {name}"),
                        &format!(
                            "A new account registered and awaits activation.\n\n\
                             user:         {name}\n\
                             display name: {display}\n\
                             registered:   {now} from {source}\n\n\
                             It cannot sign in until an administrator activates it\n\
                             (User administration). If you expected nothing here,\n\
                             the row can simply be left inactive - or removed in\n\
                             User administration once it shows up there."
                        ),
                    )
                    .await;
            });
        }
        return Ok((
            StatusCode::ACCEPTED,
            Json(json!({ "user": user, "pending_activation": true })),
        )
            .into_response());
    }

    let token = state
        .db
        .create_session(
            user.id,
            state.config.session_ttl,
            cap_user_agent(
                headers
                    .get(header::USER_AGENT)
                    .and_then(|v| v.to_str().ok()),
            ),
        )
        .await?;
    let body = Json(json!({ "user": user }));
    Ok((
        [(
            header::SET_COOKIE,
            session_cookie(&token, state.config.session_ttl, state.config.secure_cookie),
        )],
        body,
    )
        .into_response())
}

pub async fn login_banner(
    State(state): State<SharedState>,
    headers: HeaderMap,
    Query(params): Query<LangQuery>,
) -> Json<Value> {
    Json(json!({
        "banner": banner_for_request(&state.config, params.lang.as_deref(), &headers)
    }))
}

/// POST /api/login – verify credentials and open a session.
///
/// Correct credentials on a deactivated account are rejected with
/// [`AppError::InactiveAccount`] (403) instead of a generic 401, so the user
/// learns that the account is merely waiting to be activated.
pub async fn login(
    State(state): State<SharedState>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(req): Json<LoginRequest>,
) -> Result<Response, AppError> {
    let username = req.username.trim().to_lowercase();
    let source = addr.ip().to_string();
    // Account backoff and the source's failed-attempt budget answer
    // before any work: a locked name never reaches the database or Argon2,
    // so waiting out a window also costs the server nothing (F1).
    state.login_gate(&username, &source)?;

    let Some(found) = state.db.find_user_by_username(username.clone()).await? else {
        state.login_failed(&username, &source);
        // An unknown name pays the same Argon2 verification a wrong
        // password pays, so this 401 cannot be timed apart from a real
        // one (Audit.md F10). The rate limiter bounds how often anyone
        // can spend it.
        let _ = verify_password(&req.password, TIMING_DUMMY_HASH);
        return Err(AppError::Unauthorized);
    };

    if !verify_password(&req.password, &found.password_hash) {
        state.login_failed(&username, &source);
        return Err(AppError::Unauthorized);
    }
    // The password was correct: the holder just proved they are the
    // holder, so the wrong ones before them are forgiven (F1).
    state.login_succeeded(&username);

    if !found.user.is_active {
        return Err(AppError::InactiveAccount);
    }

    let token = state
        .db
        .create_session(
            found.user.id,
            state.config.session_ttl,
            cap_user_agent(
                headers
                    .get(header::USER_AGENT)
                    .and_then(|v| v.to_str().ok()),
            ),
        )
        .await?;
    let body = Json(json!({ "user": found.user }));
    Ok((
        [(
            header::SET_COOKIE,
            session_cookie(&token, state.config.session_ttl, state.config.secure_cookie),
        )],
        body,
    )
        .into_response())
}

/// POST /api/logout – invalidate the current session.
pub async fn logout(
    State(state): State<SharedState>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    if let Some(token) = crate::auth::token_from_cookie_header(
        headers.get(header::COOKIE).and_then(|v| v.to_str().ok()),
    ) {
        state.db.delete_session(token).await?;
    }
    Ok((
        [(header::SET_COOKIE, clear_cookie())],
        Json(json!({ "ok": true })),
    )
        .into_response())
}

/// GET /api/me – return the currently logged-in user, plus how many bytes of
/// the storage quota are used (the topbar shows `used_bytes of quota_bytes`).
pub async fn me(
    State(state): State<SharedState>,
    user: AuthUser,
) -> Result<Json<serde_json::Value>, AppError> {
    let used_bytes = state.db.owner_usage(user.id()).await?;
    let mut me = serde_json::to_value(&user.0)
        .map_err(|e| AppError::Internal(anyhow::anyhow!("serializing user: {e}")))?;
    me["used_bytes"] = json!(used_bytes);
    Ok(Json(me))
}

/// The instance's public origin, as a mailed link needs it.
fn instance_origin(config: &crate::config::Config) -> String {
    config.webauthn_origin.clone().unwrap_or_else(|| {
        format!(
            "{}://{}:{}",
            if config.secure_cookie {
                "https"
            } else {
                "http"
            },
            config.bind,
            config.port
        )
    })
}

/// The address as the mailbox knows it: trimmed, bare (no display name)
/// and something lettre can actually deliver to. The length cap is RFC
/// 5321's.
fn normalize_email(raw: &str) -> Result<String, AppError> {
    let raw = raw.trim();
    if raw.len() > 254 {
        return Err(AppError::BadRequest("email address is too long".into()));
    }
    let parsed: lettre::message::Mailbox = raw
        .parse()
        .map_err(|_| AppError::BadRequest("email address is not a valid address".into()))?;
    // A `Name <addr>` input normalizes to the bare address.
    Ok(parsed.email.to_string())
}

/// Mint the token and put the confirmation link in the mailbox's mail -
/// the mechanics behind all three doors (sign-up, settings, resend).
async fn send_verification(state: &SharedState, user: &User) -> Result<(), AppError> {
    let Some(mailer) = state.mailer.clone() else {
        return Err(AppError::BadRequest(
            "this instance has no mail relay configured - ask its administrator".into(),
        ));
    };
    let Some(email) = user.email.clone() else {
        return Err(AppError::BadRequest("no email address on file".into()));
    };
    let token = state
        .db
        .mint_token(user.id, "verify_email".into(), 24 * 3600, 60)
        .await?;
    let link = format!(
        "{}/verify-email?token={}",
        instance_origin(&state.config),
        token
    );
    let name = user.username.clone();
    tokio::spawn(async move {
        mailer
            .notify_address(
                &email,
                "confirm your email address",
                &format!(
                    "Confirm the email address of your fxcloud account \"{name}\".\n\n\
                     Open this link to confirm it:\n\n  {link}\n\n\
                     The link works once and expires in 24 hours. Until the address\n\
                     is confirmed it cannot recover a password - and if you did not\n\
                     ask for this, nothing is lost: simply ignore this mail, the\n\
                     address stays unconfirmed and inert."
                ),
            )
            .await;
    });
    Ok(())
}

/// PUT /api/me/email – set or change the recovery mailbox.
///
/// The account's password comes first (401 when it does not match): a
/// hijacked session must not be able to redirect the password-reset path
/// to a mailbox it controls. The address starts *unverified* - it is
/// trusted exactly when its owner opens the mailed link, and every
/// earlier link dies with it.
pub async fn set_email(
    State(state): State<SharedState>,
    user: AuthUser,
    Json(req): Json<SetEmailRequest>,
) -> Result<Json<User>, AppError> {
    let found = state
        .db
        .find_user_by_username(user.0.username.clone())
        .await?
        .ok_or(AppError::Unauthorized)?;
    if !verify_password(&req.password, &found.password_hash) {
        return Err(AppError::Unauthorized);
    }
    let email = normalize_email(&req.email)?;
    let updated = state.db.set_email(user.id(), email).await?;
    send_verification(&state, &updated).await?;
    Ok(Json(updated))
}

/// POST /api/me/email/resend – the confirmation mail again (the token
/// mint enforces one per minute, so the button cannot become a cannon).
pub async fn resend_email(
    State(state): State<SharedState>,
    user: AuthUser,
) -> Result<Json<serde_json::Value>, AppError> {
    let found = state
        .db
        .find_user_by_id(user.id())
        .await?
        .ok_or(AppError::Unauthorized)?;
    if found.email.is_none() {
        return Err(AppError::BadRequest("no email address on file".into()));
    }
    if found.email_verified {
        return Err(AppError::Conflict(
            "this address is already confirmed".into(),
        ));
    }
    send_verification(&state, &found).await?;
    Ok(Json(json!({ "sent": true })))
}

/// POST /api/feedback – a note to the administrator's mailbox.
///
/// The frictionless channel (field report: testers say little because
/// saying something costs an email) - the user menu carries it, the mail
/// carries the note with its sender named, and one per minute keeps the
/// mailbox human. The ticked checklist items travel as codes and are
/// named here, so the mail reads the same whatever language the sender's
/// interface speaks.
pub async fn feedback(
    State(state): State<SharedState>,
    user: AuthUser,
    Json(req): Json<FeedbackRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let text = req.text.trim();
    if text.is_empty() && req.tried.is_empty() {
        // Ticked boxes alone are a perfectly good note (field report):
        // the complaint is that something did not work, and that is
        // already information. Neither, though, is nothing to send.
        return Err(AppError::BadRequest(
            "write a line or tick what you tried".into(),
        ));
    }
    if text.chars().count() > 4000 {
        return Err(AppError::BadRequest(
            "the note is too long (max 4000 characters)".into(),
        ));
    }
    state.feedback_take(user.id())?;
    let Some(mailer) = state.mailer.clone() else {
        return Err(AppError::BadRequest(
            "this instance has no mail relay configured - ask its administrator".into(),
        ));
    };
    const TRIED: [(&str, &str); 4] = [
        ("videos", "videos (large ones too)"),
        ("share", "sharing into fxcloud from other apps"),
        ("reset", "the password reset"),
        ("office", "office documents"),
    ];
    let tried: Vec<&str> = req
        .tried
        .iter()
        .filter_map(|code| {
            TRIED
                .iter()
                .find(|(c, _)| c == code)
                .map(|(_, label)| *label)
        })
        .collect();
    let name = user.0.username.clone();
    let display = user.0.display_name.clone();
    let mut body = format!("Feedback from \"{name}\" ({display}).\n");
    if !tried.is_empty() {
        body.push_str("\nTried:\n");
        for line in &tried {
            body.push_str("  - ");
            body.push_str(line);
            body.push('\n');
        }
    }
    if !text.is_empty() {
        body.push_str("\nSays:\n\n");
        body.push_str(text);
    }
    tokio::spawn(async move {
        mailer.notify(&format!("feedback from {name}"), &body).await;
    });
    Ok(Json(json!({ "sent": true })))
}

/// POST /api/verify-email – redeem the mailed confirmation link.
/// No session: the token *is* the proof of the mailbox. Invalid, expired
/// and already-used links are one deliberately indistinguishable answer.
pub async fn verify_email(
    State(state): State<SharedState>,
    Json(req): Json<TokenRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let user = state
        .db
        .redeem_token("verify_email".into(), req.token)
        .await?
        .ok_or_else(|| AppError::BadRequest("this link is invalid or has expired".into()))?;
    state.db.mark_email_verified(user.id).await?;
    Ok(Json(json!({ "verified": true, "username": user.username })))
}

/// POST /api/forgot – begin a password reset.
///
/// The answer is one uniform sentence: the username, the mailbox's
/// existence and the account state must not be readable from here (the
/// same discipline as the sign-in's timing). A mail goes out only for
/// an active account with a *verified* address - "not every stray
/// address may reset a password" - and minting supersedes the previous
/// link while rate-limiting the button to one mail a minute.
pub async fn forgot(
    State(state): State<SharedState>,
    Json(req): Json<ForgotRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let username = req.username.trim().to_lowercase();
    if username.len() >= 3 {
        if let Err(e) = send_reset(&state, &username).await {
            tracing::warn!(error = %e, user = %username, "password reset mail not sent");
        }
    }
    Ok(Json(json!({
        "sent": true,
        "message": "if the account exists with a confirmed address, a reset link is on its way",
    })))
}

/// The reset mail for an account that qualifies. Anything else is a
/// silent no-op on purpose - the route answers the same sentence
/// either way.
async fn send_reset(state: &SharedState, username: &str) -> Result<(), AppError> {
    let Some(mailer) = state.mailer.clone() else {
        return Err(AppError::BadRequest("no mail relay configured".into()));
    };
    let found = state
        .db
        .find_user_by_username(username.to_string())
        .await?
        .ok_or(AppError::NotFound)?;
    let user = found.user;
    if !user.is_active || !user.email_verified {
        return Ok(());
    }
    let Some(email) = user.email.clone() else {
        return Ok(());
    };
    let token = state
        .db
        .mint_token(user.id, "reset_password".into(), 3600, 60)
        .await?;
    let link = format!("{}/reset?token={}", instance_origin(&state.config), token);
    let name = user.username.clone();
    tokio::spawn(async move {
        mailer
            .notify_address(
                &email,
                "reset your password",
                &format!(
                    "A password reset was requested for your fxcloud account \"{name}\".\n\n\
                     Open this link to set a new password:\n\n  {link}\n\n\
                     The link works once and expires in 1 hour. If you did not ask\n\
                     for this, ignore this mail - the password stays as it is.\n\n\
                     One warning that only you can act on: this account's encrypted\n\
                     files are locked with the *old* password. A new password does\n\
                     not open them - the recovery key does (the reset page offers\n\
                     the field for it). Without that key they stay locked forever."
                ),
            )
            .await;
    });
    Ok(())
}

/// POST /api/reset/keys – the wrapped key material behind a reset token.
///
/// No session exists yet (that is the point of the whole exercise), and
/// the material is useless without the old passphrase or the recovery
/// key - the token, proven in the mailbox, is the authority that hands
/// it over. The token is *not* consumed here: the redemption happens
/// once, at the end.
pub async fn reset_keys(
    State(state): State<SharedState>,
    Json(req): Json<TokenRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let user = state
        .db
        .peek_token("reset_password".into(), req.token)
        .await?
        .ok_or_else(|| AppError::BadRequest("this link is invalid or has expired".into()))?;
    let keys = state.db.get_own_keys(user.id).await?;
    Ok(Json(json!({ "keys": keys })))
}

/// POST /api/reset – set a new password from the mailed link.
///
/// The token is consumed here, and every session of the account dies
/// with the old hash (a reset is the incident response for a forgotten
/// credential - nothing the old one minted may survive). The optional
/// `keys` half is the recovery-key path: without it the encrypted
/// content stays locked under the old passphrase, which no server-side
/// reset can undo (ENCRYPTION.md 5.7).
pub async fn reset_password(
    State(state): State<SharedState>,
    Json(req): Json<ResetRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let user = state
        .db
        .redeem_token("reset_password".into(), req.token)
        .await?
        .ok_or_else(|| AppError::BadRequest("this link is invalid or has expired".into()))?;
    if req.password.len() < 8 {
        return Err(AppError::BadRequest(
            "password must be at least 8 characters".into(),
        ));
    }
    let restored = req.keys.is_some();
    if let Some(keys) = req.keys {
        state.db.rewrap_keys(user.id, keys).await?;
    }
    let hash = hash_password(&req.password)?;
    state.db.set_password(user.id, hash, None).await?;
    // The mailbox hears the door moved.
    if let (Some(mailer), Some(email)) = (state.mailer.clone(), user.email.clone()) {
        let name = user.username.clone();
        tokio::spawn(async move {
            mailer
                .notify_address(
                    &email,
                    "your password was changed",
                    &format!(
                        "The password of your fxcloud account \"{name}\" was just reset\n\
                         through the link mailed to this address, and every session\n\
                         was signed out.\n\nIf that was not you, act now: set another\n\
                         password from Settings and check who reads this mailbox."
                    ),
                )
                .await;
        });
    }
    Ok(Json(json!({ "ok": true, "keys_restored": restored })))
}

/// PUT /api/me – save the settings from the user menu (display name, theme,
/// version-retention bounds).
///
/// Only the fields present in the body are written, so each section of the
/// dialog saves independently. The theme value is validated server-side
/// against the two known themes, the retention bounds against being
/// non-negative; the display name is trimmed and cannot be empty - an empty
/// label would leave the topbar saying nothing at all.
pub async fn update_me(
    State(state): State<SharedState>,
    user: AuthUser,
    Json(req): Json<UpdateMeRequest>,
) -> Result<Json<User>, AppError> {
    let no_fields = req.display_name.is_none()
        && req.theme.is_none()
        && req.version_keep_n.is_none()
        && req.version_keep_days.is_none()
        && req.auto_unlock.is_none();
    let display_name = req.display_name.map(|d| d.trim().to_string());
    if let Some(name) = &display_name {
        if name.is_empty() {
            return Err(AppError::BadRequest("display name cannot be empty".into()));
        }
        if name.chars().count() > 100 {
            return Err(AppError::BadRequest(
                "display name too long (max 100 characters)".into(),
            ));
        }
    }
    if no_fields {
        return Err(AppError::BadRequest("nothing to update".into()));
    }
    let updated = state
        .db
        .update_settings(
            user.id(),
            display_name,
            req.theme,
            req.version_keep_n,
            req.version_keep_days,
            req.auto_unlock,
        )
        .await?;
    Ok(Json(updated))
}

/// PUT /api/me/password – change the signed-in user's password.
///
/// The current password is verified first (401 when it does not match) and
/// the new one gets the same length floor as registration. Every *other*
/// session of the account is dropped with the change (F3): a password
/// change is the incident response for a stolen credential, so the
/// sessions the old password minted cannot outlive it. The caller's own
/// session stays open - it authenticated this very request - so the menu
/// keeps being usable afterwards.
pub async fn change_password(
    State(state): State<SharedState>,
    user: AuthUser,
    headers: HeaderMap,
    Json(req): Json<ChangePasswordRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let found = state
        .db
        .find_user_by_username(user.0.username.clone())
        .await?
        .ok_or(AppError::Unauthorized)?;
    if !verify_password(&req.current_password, &found.password_hash) {
        return Err(AppError::Unauthorized);
    }
    if req.new_password.len() < 8 {
        return Err(AppError::BadRequest(
            "new password must be at least 8 characters".into(),
        ));
    }
    let hash = hash_password(&req.new_password)?;
    // The session that made the change is kept alive by naming it; every
    // other session of this account goes with the old hash. The token is
    // read straight from the request's cookie header - `AuthUser` resolved
    // it already, but carries only the user, not the string it came from.
    let keep = token_from_cookie_header(headers.get(header::COOKIE).and_then(|v| v.to_str().ok()));
    state.db.set_password(user.id(), hash, keep).await?;
    Ok(Json(json!({ "ok": true })))
}

/// GET /api/me/sessions - the caller's live sessions (Audit.md F4).
///
/// The answer carries the public handle and the three timestamps, never
/// the token: a listing a script could read would defeat the HttpOnly
/// cookie it is meant to protect. `current` names the session making the
/// call, so the UI can mark "this device".
pub async fn list_sessions(
    State(state): State<SharedState>,
    headers: HeaderMap,
    user: AuthUser,
) -> Result<Json<Value>, AppError> {
    let token = token_from_cookie_header(headers.get(header::COOKIE).and_then(|v| v.to_str().ok()));
    // The flag compares handles, never secrets: resolve the caller's own
    // cookie to its sid first, then match that against each row's sid.
    let current_sid = match token {
        Some(t) => state.db.session_sid(t).await?,
        None => None,
    };
    let sessions = state.db.list_sessions(user.id()).await?;
    let list: Vec<Value> = sessions
        .into_iter()
        .map(|s| {
            json!({
                "sid": s.sid,
                "created_at": s.created_at,
                "last_seen_at": s.last_seen_at,
                "expires_at": s.expires_at,
                "user_agent": s.user_agent,
                "current": current_sid.as_deref() == Some(s.sid.as_str()),
            })
        })
        .collect();
    Ok(Json(json!(list)))
}

/// DELETE /api/me/sessions - end every session except the caller's own
/// (Audit.md F4): the incident button when another device may hold a
/// stolen cookie. The count tells the UI what actually died; the
/// session that pressed the button keeps working.
pub async fn revoke_other_sessions(
    State(state): State<SharedState>,
    headers: HeaderMap,
    user: AuthUser,
) -> Result<Json<Value>, AppError> {
    let token = token_from_cookie_header(headers.get(header::COOKIE).and_then(|v| v.to_str().ok()))
        .ok_or(AppError::Unauthorized)?;
    let sid = state
        .db
        .session_sid(token)
        .await?
        .ok_or(AppError::Unauthorized)?;
    let ended = state.db.delete_other_sessions(user.id(), sid).await?;
    Ok(Json(json!({ "ended": ended })))
}

/// DELETE /api/me/sessions/{sid} - end one session by its public
/// handle. A handle that is not one of the caller's own matches nothing
/// and answers 404, so the endpoint cannot probe for other accounts'
/// sessions, and the sid itself carries no power of its own.
pub async fn revoke_session(
    State(state): State<SharedState>,
    Path(sid): Path<String>,
    user: AuthUser,
) -> Result<Response, AppError> {
    if state.db.delete_session_by_sid(user.id(), sid).await? {
        Ok(StatusCode::NO_CONTENT.into_response())
    } else {
        Err(AppError::NotFound)
    }
}

/// GET /api/users – every account but the caller's own, so the share dialog
/// can offer the possible grantees as a dropdown instead of requiring the
/// username to be typed from memory.
///
/// Returns only what a grantee picker needs: `username`, `display_name` and
/// `is_active` (inactive accounts are still shareable — the share simply
/// becomes visible once the account is activated, see concepts/accounts.md).
pub async fn list_users(
    State(state): State<SharedState>,
    user: AuthUser,
) -> Result<Json<Vec<UserOption>>, AppError> {
    Ok(Json(state.db.list_share_targets(user.id()).await?))
}

/// Helper so handlers can return `204` with no body where needed.
#[allow(dead_code)]
pub fn no_content() -> Response {
    StatusCode::NO_CONTENT.into_response()
}
