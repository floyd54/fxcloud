//! Automatic database backups (Audit.md F12).
//!
//! The SQLite file is the one artefact whose loss takes the whole service
//! with it: blobs can be re-sent by whoever sent them, but the rows - who
//! owns what, who shares what, every wrapped key - exist exactly once.
//! So the service keeps a rolling set of verified snapshots:
//!
//! - `VACUUM INTO` copies through the pager like a reader: consistent at
//!   one instant, online (writers never wait under WAL, the service keeps
//!   serving while this runs), and compacted.
//! - every snapshot is opened and `PRAGMA integrity_check`ed before it is
//!   named a backup; a copy that fails is deleted and reported, loudly.
//! - the directory is created 0700 and every file is chmod 0600: a backup
//!   contains the same password hashes and wrapped keys as the database
//!   and is treated as such.
//! - the newest generations are kept (`FXCLOUD_BACKUP_KEEP`), by name -
//!   the names carry their UTC timestamp and sort chronologically.
//!
//! Blobs are deliberately not in here: they are plain files any file-level
//! backup takes along (and see migrations/025 - their checksums notice
//! damage). This is the database's insurance.

use std::path::{Path, PathBuf};

use anyhow::Context as _;

use crate::db::Db;

/// One backup generation's name: `fxcloud-YYYYMMDD-HHMMSS-ffffff.db`
/// (UTC, microseconds). The name is the sort key for [`backups_to_prune`],
/// so it must sort exactly in creation order - microseconds because
/// backups may legitimately follow each other within one second (a test,
/// a manual trigger), and a name that looks older would be rotated out
/// the moment it is written.
fn backup_name(stamp: &str) -> String {
    format!("fxcloud-{stamp}.db")
}

/// The generation names to delete so that `keep` survive: the list is
/// sorted (names carry their timestamp), the newest `keep` stay.
fn backups_to_prune(names: &mut Vec<String>, keep: usize) -> Vec<String> {
    names.sort();
    let surplus = names.len().saturating_sub(keep);
    names.drain(..surplus).collect()
}

/// Write, verify and install one snapshot, then rotate. Returns the new
/// generation's path. Failures leave the previous generations untouched:
/// the worst case for a backup run is "nothing new", never "less than
/// before".
pub async fn run_backup(db: &Db, dir: &Path, keep: usize) -> anyhow::Result<PathBuf> {
    std::fs::create_dir_all(dir).with_context(|| format!("creating {dir:?}"))?;
    // The directory gates its contents even where a umask is loose.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700));
    }
    let stamp = chrono::Utc::now().format("%Y%m%d-%H%M%S-%6f").to_string();
    let name = backup_name(&stamp);
    let final_path = dir.join(&name);
    let tmp = dir.join(format!("{name}.partial"));
    // A previous run killed mid-copy leaves its partial behind - it is
    // ours to overwrite, it is not a generation.
    let _ = std::fs::remove_file(&tmp);
    db.backup_to(&tmp).await?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600));
    }
    if let Err(e) = verify(&tmp) {
        let _ = std::fs::remove_file(&tmp);
        return Err(e);
    }
    std::fs::rename(&tmp, &final_path)
        .with_context(|| format!("installing backup {final_path:?}"))?;
    prune(dir, keep, &final_path)?;
    Ok(final_path)
}

/// The age of the newest generation in seconds, or `None` when there is
/// none. What the schedule counts its interval against: the clock runs
/// from the last *backup*, not from the last service start - restarts
/// must never postpone a due one (field report: a service restarted more
/// often than the interval would otherwise never make an automatic
/// backup at all, and "daily" would mean "whenever nobody restarts").
pub fn newest_age_secs(dir: &Path) -> Option<u64> {
    let newest = std::fs::read_dir(dir)
        .ok()?
        .filter_map(|e| e.ok())
        .filter(|e| {
            let name = e.file_name();
            let name = name.to_string_lossy();
            name.starts_with("fxcloud-") && name.ends_with(".db")
        })
        .filter_map(|e| e.metadata().ok().and_then(|m| m.modified().ok()))
        .max()?;
    std::time::SystemTime::now()
        .duration_since(newest)
        .ok()
        .map(|d| d.as_secs())
}

/// Open a finished copy and run SQLite's own integrity walk over it: a
/// snapshot that cannot be opened and checked is not a backup yet.
fn verify(path: &Path) -> anyhow::Result<()> {
    let conn =
        rusqlite::Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
            .with_context(|| format!("opening backup {path:?}"))?;
    let verdict: String = conn
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .with_context(|| format!("checking backup {path:?}"))?;
    if verdict != "ok" {
        anyhow::bail!("backup {path:?} failed integrity_check: {verdict}");
    }
    Ok(())
}

/// Rotation: keep the newest `keep` generations in `dir` - never the one
/// just installed (`protect`), so a burst of runs can never rotate out
/// the generation they just wrote.
fn prune(dir: &Path, keep: usize, protect: &Path) -> anyhow::Result<()> {
    let mut names = Vec::new();
    for entry in std::fs::read_dir(dir).with_context(|| format!("reading {dir:?}"))? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if entry.path() == protect {
            continue;
        }
        if name.starts_with("fxcloud-") && name.ends_with(".db") {
            names.push(name);
        }
    }
    for name in backups_to_prune(&mut names, keep.saturating_sub(1)) {
        let _ = std::fs::remove_file(dir.join(name));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pruning_keeps_the_newest_generations() {
        let mut names = vec![
            "fxcloud-20260101-000000.db".to_string(),
            "fxcloud-20260103-000000.db".to_string(),
            "fxcloud-20260102-000000.db".to_string(),
        ];
        let pruned = backups_to_prune(&mut names, 2);
        assert_eq!(pruned, vec!["fxcloud-20260101-000000.db".to_string()]);
        assert_eq!(names.len(), 2);
    }

    #[test]
    fn the_schedule_counts_from_the_last_backup() {
        let dir = std::env::temp_dir().join(format!(
            "fxcloud-age-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .subsec_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        // An empty directory: nothing to count the interval against.
        assert!(newest_age_secs(&dir).is_none());
        // One generation "now": the age is ~0, so a restart a second
        // later does not make the next backup due for a day.
        std::fs::write(dir.join("fxcloud-20261202-000000-000000.db"), b"x").unwrap();
        assert!(newest_age_secs(&dir).unwrap() < 5);
        // Something that is not a generation does not count.
        std::fs::remove_file(dir.join("fxcloud-20261202-000000-000000.db")).unwrap();
        std::fs::write(dir.join("notes.txt"), b"x").unwrap();
        assert!(newest_age_secs(&dir).is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn nothing_is_pruned_below_the_bound() {
        let mut names = vec!["fxcloud-20260101-000000.db".to_string()];
        assert!(backups_to_prune(&mut names, 5).is_empty());
    }

    #[test]
    fn names_sort_in_creation_order() {
        // The name is the rotation's sort key: same-second generations
        // (a burst of runs) must order by their fractional seconds.
        let mut names = vec![
            backup_name("20260101-120000-000500"),
            backup_name("20260101-120000-000100"),
            backup_name("20260101-120001-000000"),
        ];
        let pruned = backups_to_prune(&mut names, 2);
        assert_eq!(pruned, vec![backup_name("20260101-120000-000100")]);
        assert_eq!(
            names,
            vec![
                backup_name("20260101-120000-000500"),
                backup_name("20260101-120001-000000"),
            ]
        );
    }

    #[tokio::test]
    async fn backups_verify_and_rotate() {
        static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let n = N.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("fxcloud-backup-{}-{n}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let db = Db::open(&dir.join("fxcloud.db")).unwrap();
        let out = run_backup(&db, &dir.join("backups"), 2).await.unwrap();
        assert!(out.exists(), "the snapshot is installed under its name");
        verify(&out).unwrap();
        // Three more generations inside the same second: the rotation
        // keeps two and every generation verifies.
        for _ in 0..3 {
            let gen = run_backup(&db, &dir.join("backups"), 2).await.unwrap();
            verify(&gen).unwrap();
        }
        let kept = std::fs::read_dir(dir.join("backups"))
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().ends_with(".db"))
            .count();
        assert_eq!(kept, 2, "rotation keeps exactly FXCLOUD_BACKUP_KEEP");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
