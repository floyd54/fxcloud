use axum::Json;
use serde_json::{json, Value};

/// GET /api/version - the build's version. Unauthenticated on
/// purpose: the app's About shows it next to its own, the web reads
/// it for the same dialog, and a version number is no secret.
pub async fn version() -> Json<Value> {
    Json(json!({ "version": env!("CARGO_PKG_VERSION") }))
}
