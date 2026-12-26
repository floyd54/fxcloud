pub mod file;
pub mod group;
pub mod keys;
pub mod link;
pub mod passkey;
pub mod session;
pub mod share;
pub mod user;

use std::path::Path;

use r2d2::Pool;
use r2d2_sqlite::SqliteConnectionManager;
use rusqlite::Connection;

use crate::error::AppError;

pub type DbPool = Pool<SqliteConnectionManager>;

/// A thin, async-friendly wrapper around an SQLite connection pool.
///
/// SQLite calls are blocking, so every operation is transparently moved onto
/// the blocking thread pool via [`tokio::task::spawn_blocking`]. Handlers can
/// therefore `await` database methods directly without stalling the runtime.
#[derive(Clone)]
pub struct Db {
    pool: DbPool,
}

impl Db {
    /// Open (and migrate) the database at `path`, returning a pooled handle.
    pub fn open(path: &Path) -> anyhow::Result<Self> {
        let manager = SqliteConnectionManager::file(path).with_init(|conn| {
            conn.execute_batch(
                // FULL, not NORMAL: every commit is fsynced before the
                // transaction reports done. The database is the one file
                // whose loss takes the whole service with it (Audit.md
                // F12 used to accept the power-loss window; "data
                // integrity is the highest priority" does not). This
                // workload writes light rows, not a write storm - the fsync
                // costs milliseconds.
                "PRAGMA journal_mode = WAL;
                 PRAGMA foreign_keys = ON;
                 PRAGMA synchronous = FULL;
                 PRAGMA busy_timeout = 5000;",
            )
        });
        let pool = Pool::builder()
            .max_size(8)
            .build(manager)
            .map_err(|e| anyhow::anyhow!("failed to build db pool: {e}"))?;

        let db = Self { pool };
        db.migrate()?;
        Ok(db)
    }

    /// Run a blocking closure with a pooled connection, off the async runtime.
    async fn run<T, F>(&self, f: F) -> Result<T, AppError>
    where
        T: Send + 'static,
        F: FnOnce(&mut Connection) -> Result<T, AppError> + Send + 'static,
    {
        let pool = self.pool.clone();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            f(&mut conn)
        })
        .await
        .map_err(|_| AppError::Join)?
    }

    /// Write a consistent snapshot of the whole database to `dest`.
    ///
    /// `VACUUM INTO` is SQLite's own snapshot verb: it copies through the
    /// pager like a reader (writers never wait for it under WAL - the
    /// service keeps serving while this runs), the copy is
    /// transactionally complete at one instant (unlike a file copy), and
    /// it arrives compacted. The caller names a fresh path and verifies
    /// the result; an existing `dest` is refused (SQLite's own rule).
    pub async fn backup_to(&self, dest: &Path) -> anyhow::Result<()> {
        let dest_str = dest.to_string_lossy().to_string();
        let pool = self.pool.clone();
        tokio::task::spawn_blocking(move || -> anyhow::Result<()> {
            let conn = pool
                .get()
                .map_err(|e| anyhow::anyhow!("backup connection: {e}"))?;
            conn.execute("VACUUM INTO ?1", [dest_str.as_str()])
                .map_err(|e| anyhow::anyhow!("VACUUM INTO {dest_str}: {e}"))?;
            Ok(())
        })
        .await
        .map_err(|e| anyhow::anyhow!("backup task: {e}"))?
    }

    /// Apply any pending schema migrations, in order.
    ///
    /// Migrations are re-run on every startup, so each one must be idempotent
    /// (`IF NOT EXISTS` / guarded DDL). A statement that cannot be written
    /// idempotently in SQLite — `ALTER TABLE ADD COLUMN` has no `IF NOT
    /// EXISTS` — therefore ships a guard query: when it returns a non-zero
    /// count the migration has already been applied and is skipped.
    fn migrate(&self) -> anyhow::Result<()> {
        const MIGRATIONS: &[(&str, &str, Option<&str>)] = &[
            (
                "001_init",
                include_str!("../../migrations/001_init.sql"),
                None,
            ),
            (
                "002_shares",
                include_str!("../../migrations/002_shares.sql"),
                None,
            ),
            (
                "003_user_active",
                include_str!("../../migrations/003_user_active.sql"),
                // Skip once `users.is_active` exists.
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('users')
                     WHERE name = 'is_active'",
                ),
            ),
            (
                "004_user_quota",
                include_str!("../../migrations/004_user_quota.sql"),
                // Skip once `users.quota_bytes` exists.
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('users')
                     WHERE name = 'quota_bytes'",
                ),
            ),
            (
                "005_trash",
                include_str!("../../migrations/005_trash.sql"),
                // Skip once `files.deleted_at` exists.
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('files')
                     WHERE name = 'deleted_at'",
                ),
            ),
            (
                "006_keys",
                include_str!("../../migrations/006_keys.sql"),
                // Skip once `files.enc_version` exists.
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('files')
                     WHERE name = 'enc_version'",
                ),
            ),
            (
                "007_enc_key",
                include_str!("../../migrations/007_enc_key.sql"),
                // Skip once `files.enc_key` exists.
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('files')
                     WHERE name = 'enc_key'",
                ),
            ),
            (
                "008_share_envelopes",
                include_str!("../../migrations/008_share_envelopes.sql"),
                // Skip once `shares.envelope` exists.
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('shares')
                     WHERE name = 'envelope'",
                ),
            ),
            (
                "009_user_theme",
                include_str!("../../migrations/009_user_theme.sql"),
                // Skip once `users.theme` exists.
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('users')
                     WHERE name = 'theme'",
                ),
            ),
            (
                "010_user_admin",
                include_str!("../../migrations/010_user_admin.sql"),
                // Skip once `users.is_admin` exists.
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('users')
                     WHERE name = 'is_admin'",
                ),
            ),
            // 011 stays open: that number belonged to the withdrawn
            // passphrase-login round (reverted in f9aa1d9). The table below
            // needs no guard - `CREATE TABLE/INDEX IF NOT EXISTS` is
            // idempotent on every startup.
            (
                "012_webauthn_credentials",
                include_str!("../../migrations/012_webauthn_credentials.sql"),
                None,
            ),
            (
                "013_sessions_meta",
                include_str!("../../migrations/013_sessions_meta.sql"),
                // Skip once `sessions.sid` exists.
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('sessions')
                     WHERE name = 'sid'",
                ),
            ),
            // File version history: the table needs no guard
            // (`CREATE ... IF NOT EXISTS`), the two retention columns each
            // ship their own migration file and guard, as every added
            // column has since 003.
            (
                "014_file_versions",
                include_str!("../../migrations/014_file_versions.sql"),
                None,
            ),
            (
                "015_user_version_keep_n",
                include_str!("../../migrations/015_user_version_keep_n.sql"),
                // Skip once `users.version_keep_n` exists.
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('users')
                     WHERE name = 'version_keep_n'",
                ),
            ),
            (
                "016_user_version_keep_days",
                include_str!("../../migrations/016_user_version_keep_days.sql"),
                // Skip once `users.version_keep_days` exists.
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('users')
                     WHERE name = 'version_keep_days'",
                ),
            ),
            (
                "017_groups",
                include_str!("../../migrations/017_groups.sql"),
                // Skip once `files.owner_group_id` exists (the tables in it
                // are `IF NOT EXISTS`, the column cannot be).
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('files')
                     WHERE name = 'owner_group_id'",
                ),
            ),
            // Public links: one table, `CREATE ... IF NOT EXISTS` idempotent
            // on every startup, no column guard needed.
            (
                "018_public_links",
                include_str!("../../migrations/018_public_links.sql"),
                None,
            ),
            // The folder write zone (ENCRYPTION.md phase 4): a flag column,
            // so the pragma guard every column addition carries here.
            (
                "019_enc_zone",
                include_str!("../../migrations/019_enc_zone.sql"),
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('files')
                     WHERE name = 'enc_zone'",
                ),
            ),
            // The recovery key wrapped under the passphrase KEK (phase 4,
            // ENCRYPTION.md 5.7) - nullable, rows set up earlier stay NULL.
            (
                "020_wrapped_recovery",
                include_str!("../../migrations/020_wrapped_recovery.sql"),
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('user_keys')
                     WHERE name = 'wrapped_recovery'",
                ),
            ),
            // The auto-unlock switch (ENCRYPTION.md 5.7): a flag column,
            // so the pragma guard every column addition carries here.
            (
                "021_user_auto_unlock",
                include_str!("../../migrations/021_user_auto_unlock.sql"),
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('users')
                     WHERE name = 'auto_unlock'",
                ),
            ),
            // The names-at-rest flag (concepts/names.md, phase 6 S3):
            // per-folder opt-in, inherited by every row created or moved
            // below a flagged parent.
            (
                "022_name_enc",
                include_str!("../../migrations/022_name_enc.sql"),
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('files')
                     WHERE name = 'name_enc'",
                ),
            ),
            // The timeline's capture date (media_date.rs): photos and
            // videos group by when they were taken, not when they were
            // uploaded. Both columns carry their own guard, like every
            // column addition here.
            (
                "023_taken_at",
                include_str!("../../migrations/023_taken_at.sql"),
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('files')
                     WHERE name = 'taken_at'",
                ),
            ),
            (
                "024_date_checked",
                include_str!("../../migrations/024_date_checked.sql"),
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('files')
                     WHERE name = 'date_checked'",
                ),
            ),
            // Blob integrity (content checksums): three columns, one
            // feature - the scrub walks them (Db::scrub_candidates).
            (
                "025_content_hash",
                include_str!("../../migrations/025_content_hash.sql"),
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('files')
                     WHERE name = 'content_hash'",
                ),
            ),
            // The same for version-history blobs (Db::version_scrub_candidates).
            (
                "026_version_hash",
                include_str!("../../migrations/026_version_hash.sql"),
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('file_versions')
                     WHERE name = 'content_hash'",
                ),
            ),
            // The recovery mailbox + its proof (migration 027).
            (
                "027_user_email",
                include_str!("../../migrations/027_user_email.sql"),
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('users')
                     WHERE name = 'email'",
                ),
            ),
            // Single-use mailed tokens: `CREATE TABLE IF NOT EXISTS`
            // needs no guard.
            (
                "028_user_tokens",
                include_str!("../../migrations/028_user_tokens.sql"),
                None,
            ),
            // Optional passwords on public links (public_links.md
            // section 14): guarded like the column migrations.
            (
                "029_link_password",
                include_str!("../../migrations/029_link_password.sql"),
                Some(
                    "SELECT COUNT(*) FROM pragma_table_info('public_links')
                     WHERE name = 'pass_hash'",
                ),
            ),
        ];
        let conn = self.pool.get()?;
        for (name, sql, guard) in MIGRATIONS {
            if let Some(guard) = guard {
                let applied: i64 = conn.query_row(guard, [], |r| r.get(0))?;
                if applied > 0 {
                    continue;
                }
            }
            conn.execute_batch(sql)
                .map_err(|e| anyhow::anyhow!("migration {name} failed: {e}"))?;
        }
        Ok(())
    }
}
