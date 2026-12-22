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
}

/// GET /api/search?q=... - find files by name (and, for plaintext text
/// files, by content) across every readable root.
pub async fn search(
    State(state): State<SharedState>,
    user: AuthUser,
    Query(q): Query<SearchQuery>,
) -> Result<Json<serde_json::Value>, AppError> {
    let needle = q.q.trim();
    let len = needle.chars().count();
    if len < Q_MIN {
        return Err(AppError::BadRequest(
            "search needs at least 2 characters".into(),
        ));
    }
    if len > Q_MAX {
        return Err(AppError::BadRequest("search query is too long".into()));
    }
    let lower = needle.to_lowercase();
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
            if e.name.to_lowercase().contains(&lower) {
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
            // Exact case first (the offset is then exact), the folded
            // copy as the fallback (its offset is snapped to char
            // boundaries in the snippet).
            let pos = text
                .find(needle)
                .or_else(|| text.to_lowercase().find(&lower));
            if let Some(pos) = pos {
                text_hits.push((e, snippet_of(&text, pos)));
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

/// The match's context: up to SNIPPET_PAD bytes either side, cut on
/// char boundaries - a lowercased offset can drift a little for
/// non-ASCII, and a snippet is never split mid-codepoint.
fn snippet_of(text: &str, pos: usize) -> String {
    let bytes = text.as_bytes();
    let mut start = pos.min(bytes.len()).saturating_sub(SNIPPET_PAD);
    while start < pos && !text.is_char_boundary(start) {
        start += 1;
    }
    let mut end = (pos.saturating_add(SNIPPET_PAD)).min(bytes.len());
    while end > pos && end > start && !text.is_char_boundary(end) {
        end -= 1;
    }
    let mut out = String::new();
    if start > 0 {
        out.push_str("...");
    }
    if start < end {
        out.push_str(&text[start..end]);
    }
    if end < bytes.len() {
        out.push_str("...");
    }
    out
}
