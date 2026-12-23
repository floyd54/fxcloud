//! Search (concepts/search.md): filenames and plaintext full-text.
//!
//! One walk over everything the account can read, case-insensitive
//! substring matching on names, and - for plaintext text files within
//! the caps - a content scan. The server never reads ciphertext: an
//! encrypted file can be found by its name, its contents are out of
//! reach by design (section 6 of the concept). Caps keep one query
//! honest, and `"truncated"` says when they bit.

use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};

use axum::extract::{Query, State};
use axum::Json;
use serde::Deserialize;
use serde_json::json;
use tokio::io::AsyncReadExt;

use crate::auth::AuthUser;
use crate::error::AppError;
use crate::models::FileEntry;
use crate::web::routes::files::{extension_type, fill_taken_dates};
use crate::web::state::SharedState;

/// The query bounds (concepts/search.md section 3).
const Q_MIN: usize = 2;
const Q_MAX: usize = 100;
/// The regex pattern's own bound (concepts/search.md section 7): a
/// pattern is code in disguise, so it gets a length too.
const PATTERN_MAX: usize = 200;
/// Content search is capped hard: a personal collection is walked, not
/// indexed, so one query reads at most this much per file and this
/// many files, for this long - and says so when a cap bites.
const TEXT_MAX_BYTES: u64 = 1024 * 1024;
const TEXT_SCAN_MAX: usize = 1000;
const BUDGET: Duration = Duration::from_secs(3);
const RESULT_MAX: usize = 200;
const SNIPPET_PAD: usize = 80;

#[derive(Deserialize)]
pub struct SearchQuery {
    pub q: String,
    /// `substring` (default) or `regex` - explicit, never inferred
    /// from the pattern's shape (decision 12).
    pub mode: Option<String>,
}

/// What one query matches with. Both variants are case-insensitive and
/// unanchored: a regex finds a substring unless it carries `^`/`$`,
/// exactly like the plain mode.
enum Matcher {
    Substring { needle: String, lower: String },
    Regex(regex::Regex),
}

impl Matcher {
    fn new(q: &str, mode: &str) -> Result<Matcher, AppError> {
        match mode {
            "substring" => {
                if q.chars().count() > Q_MAX {
                    return Err(AppError::BadRequest("search query is too long".into()));
                }
                Ok(Matcher::Substring {
                    needle: q.to_string(),
                    lower: q.to_lowercase(),
                })
            }
            "regex" => {
                if q.chars().count() > PATTERN_MAX {
                    return Err(AppError::BadRequest("pattern is too long".into()));
                }
                // Compile before the walk: an invalid pattern costs one
                // error, not a traversal. The crate's message travels
                // verbatim (decision 11).
                regex::RegexBuilder::new(q)
                    .case_insensitive(true)
                    .build()
                    .map(Matcher::Regex)
                    .map_err(|e| AppError::BadRequest(format!("invalid pattern: {e}")))
            }
            _ => Err(AppError::BadRequest(
                "mode must be substring or regex".into(),
            )),
        }
    }

    fn name_match(&self, name: &str) -> bool {
        match self {
            Matcher::Substring { lower, .. } => name.to_lowercase().contains(lower),
            Matcher::Regex(r) => r.is_match(name),
        }
    }

    /// The content match with its span (the snippet shows what was
    /// actually caught). The substring variant prefers the exact-case
    /// offset, the folded one is a fallback.
    fn content_match(&self, text: &str) -> Option<(usize, usize)> {
        match self {
            Matcher::Substring { needle, lower } => text
                .find(needle)
                .map(|s| (s, s + needle.len()))
                .or_else(|| {
                    text.to_lowercase()
                        .find(lower)
                        .map(|s| (s, s + lower.len()))
                }),
            Matcher::Regex(r) => r.find(text).map(|m| (m.start(), m.end())),
        }
    }
}

/// GET /api/search?q=... - find files by name (and, for plaintext text
/// files, by content) across every readable root.
pub async fn search(
    State(state): State<SharedState>,
    user: AuthUser,
    Query(q): Query<SearchQuery>,
) -> Result<Json<serde_json::Value>, AppError> {
    let needle = q.q.trim();
    if needle.chars().count() < Q_MIN {
        return Err(AppError::BadRequest(
            "search needs at least 2 characters".into(),
        ));
    }
    let matcher = Matcher::new(needle, q.mode.as_deref().unwrap_or("substring"))?;
    let started = Instant::now();

    // Every root the root listing shows, then everything readable
    // below it. Deduplicated by id: a group folder can be reachable
    // twice, and the same file must not appear twice in the results.
    let roots = state.db.list_children(user.id(), None).await?;
    let mut seen: HashSet<i64> = HashSet::new();
    let mut name_hits: Vec<FileEntry> = Vec::new();
    let mut text_hits: Vec<(FileEntry, String)> = Vec::new();
    let mut scanned = 0usize;
    let mut truncated = false;

    'roots: for root in roots {
        if started.elapsed() > BUDGET {
            truncated = true;
            break;
        }
        let mut batch = vec![root];
        if batch[0].is_dir {
            for (_, e) in state.db.readable_subtree(user.id(), batch[0].id).await? {
                batch.push(e);
            }
        }
        for e in batch {
            if !seen.insert(e.id) {
                continue;
            }
            if name_hits.len() + text_hits.len() >= RESULT_MAX {
                truncated = true;
                break 'roots;
            }
            if started.elapsed() > BUDGET {
                truncated = true;
                break 'roots;
            }
            if matcher.name_match(&e.name) {
                name_hits.push(e);
                continue;
            }
            // Content: plaintext only (the server has no keys), a text
            // kind only, within the size cap, within the scan cap.
            if e.is_dir || e.enc_version > 0 || e.size > TEXT_MAX_BYTES as i64 {
                continue;
            }
            let Some(mime) = extension_type(&e.name) else {
                continue;
            };
            if !mime.starts_with("text/") {
                continue;
            }
            if scanned >= TEXT_SCAN_MAX {
                truncated = true;
                continue;
            }
            scanned += 1;
            // A blob that will not open is not a search failure - the
            // row simply has no readable content right now.
            let Ok((_, mut file, _)) = state.files.open_blob(user.id(), e.id).await else {
                continue;
            };
            let mut buf = Vec::new();
            let mut take = (&mut file).take(TEXT_MAX_BYTES);
            if take.read_to_end(&mut buf).await.is_err() {
                continue;
            }
            let text = String::from_utf8_lossy(&buf);
            if let Some((start, end)) = matcher.content_match(&text) {
                text_hits.push((e, snippet_of(&text, start, end)));
            }
        }
    }

    // The capture-date probe (the listing's helper): photo results
    // should say when they were taken, not when they were written.
    let mut filled: Vec<FileEntry> = name_hits
        .iter()
        .chain(text_hits.iter().map(|(e, _)| e))
        .cloned()
        .collect();
    fill_taken_dates(&state, &mut filled).await;
    let by_id: HashMap<i64, FileEntry> = filled.into_iter().map(|e| (e.id, e)).collect();

    // Name matches first, then text matches - the order is a promise,
    // not a ranking.
    let mut entries: Vec<serde_json::Value> = Vec::new();
    for e in name_hits {
        let Some(e) = by_id.get(&e.id) else {
            continue;
        };
        entries.push(row_json(e, "name", None));
        if entries.len() >= RESULT_MAX {
            truncated = true;
            break;
        }
    }
    for (e, snippet) in text_hits {
        let Some(e) = by_id.get(&e.id) else {
            continue;
        };
        entries.push(row_json(e, "text", Some(&snippet)));
        if entries.len() >= RESULT_MAX {
            truncated = true;
            break;
        }
    }

    Ok(Json(json!({ "entries": entries, "truncated": truncated })))
}

/// The listing's row, plus the two keys the search adds (the frontends
/// read them, everything else is the row they already parse).
fn row_json(e: &FileEntry, kind: &str, snippet: Option<&str>) -> serde_json::Value {
    let mut v = serde_json::to_value(e).unwrap_or(serde_json::Value::Null);
    v["match"] = json!(kind);
    v["snippet"] = snippet.map_or(serde_json::Value::Null, |s| json!(s));
    v
}

/// The match's context: the span itself plus up to SNIPPET_PAD bytes
/// on either side, cut on char boundaries - a lowercased offset can
/// drift a little for non-ASCII, and a snippet is never split
/// mid-codepoint.
fn snippet_of(text: &str, start: usize, end: usize) -> String {
    let bytes = text.as_bytes();
    let len = bytes.len();
    let end = end.min(len);
    let mut from = start.min(end).saturating_sub(SNIPPET_PAD);
    while from < start && !text.is_char_boundary(from) {
        from += 1;
    }
    let mut to = end.saturating_add(SNIPPET_PAD).min(len);
    while to > end && to > from && !text.is_char_boundary(to) {
        to -= 1;
    }
    let mut out = String::new();
    if from > 0 {
        out.push_str("...");
    }
    if from < to {
        out.push_str(&text[from..to]);
    }
    if to < len {
        out.push_str("...");
    }
    out
}
