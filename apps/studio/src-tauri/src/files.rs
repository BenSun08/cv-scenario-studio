//! Single-order rehearsal workspace. No caller-supplied filenames.
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{self, Read, Write},
    path::{Path, PathBuf},
};
use tempfile::{NamedTempFile, TempPath};

const PROJECT: &str = "DEMO-ARCH-001.cvproj";
pub const MAX_PROJECT: usize = 2 * 1024 * 1024;
const MAX_HTML: usize = 16 * 1024 * 1024;

pub(super) fn sha(bytes: &[u8]) -> String {
    use std::fmt::Write;
    Sha256::digest(bytes)
        .iter()
        .fold(String::with_capacity(64), |mut output, b| {
            write!(output, "{b:02x}").unwrap();
            output
        })
}

fn backup(hash: &str) -> String {
    format!("备份-{hash}.cvproj")
}

pub(super) fn read_file(path: &Path, max: usize) -> io::Result<Option<Vec<u8>>> {
    let meta = match fs::symlink_metadata(path) {
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(None),
        value => value?,
    };
    if !meta.is_file() || meta.len() > max as u64 {
        return Err(io::Error::other("不是可读取的普通文件或体积超限"));
    }
    let mut bytes = vec![];
    File::open(path)?
        .take((max + 1) as u64)
        .read_to_end(&mut bytes)?;
    if bytes.len() as u64 != meta.len() {
        return Err(io::Error::other("读取时文件发生变化"));
    }
    Ok(Some(bytes))
}

fn staged(root: &Path, bytes: &[u8]) -> io::Result<TempPath> {
    let mut out = NamedTempFile::new_in(root)?;
    out.write_all(bytes)?;
    out.as_file().sync_all()?;
    Ok(out.into_temp_path())
}

pub(super) fn verify(path: &Path, bytes: &[u8]) -> io::Result<Vec<u8>> {
    match read_file(path, bytes.len())? {
        Some(data) if data == bytes => Ok(data),
        _ => Err(io::Error::other("文件回读不一致，请保留原件")),
    }
}

pub(super) fn immutable(root: &Path, name: &str, bytes: &[u8]) -> io::Result<PathBuf> {
    let path = root.join(name);
    if !path.try_exists()? {
        let temp = staged(root, bytes)?;
        verify(&temp, bytes)?;
        temp.persist_noclobber(&path)?;
    }
    verify(&path, bytes)?;
    Ok(path)
}

struct Pending {
    ticket: String,
    temp: TempPath,
    digest: String,
    baseline: Option<String>,
}

pub struct Receipt {
    pub ticket: String,
    pub bytes: Vec<u8>,
}

pub struct Store {
    root: PathBuf,
    pending: Option<Pending>,
}

impl Store {
    pub fn new(root: PathBuf) -> Self {
        Self {
            root,
            pending: None,
        }
    }

    pub fn read(&self) -> io::Result<Option<Vec<u8>>> {
        read_file(&self.root.join(PROJECT), MAX_PROJECT)
    }

    fn original(&self, baseline: Option<&str>) -> io::Result<Option<Vec<u8>>> {
        let bytes = self.read()?;
        if bytes.as_deref().map(sha).as_deref() != baseline {
            return Err(io::Error::other("原件已变更，请先重新打开"));
        }
        Ok(bytes)
    }

    pub fn stage(&mut self, bytes: &[u8], baseline: Option<&str>) -> io::Result<Receipt> {
        self.pending = None;
        if bytes.is_empty() || bytes.len() > MAX_PROJECT {
            return Err(io::Error::other("工程为空或超过 2 MiB"));
        }
        self.original(baseline)?;
        let temp = staged(&self.root, bytes)?;
        let bytes = verify(&temp, bytes)?;
        let ticket = uuid::Uuid::new_v4().to_string();
        self.pending = Some(Pending {
            ticket: ticket.clone(),
            temp,
            digest: sha(&bytes),
            baseline: baseline.map(str::to_owned),
        });
        Ok(Receipt { ticket, bytes })
    }

    // Called only after the editor has decoded, validated and compared the
    // returned temporary file. A ticket is bound to one staged write.
    pub fn commit(&mut self, ticket: &str) -> io::Result<Vec<u8>> {
        if self.pending.as_ref().is_none_or(|p| p.ticket != ticket) {
            return Err(io::Error::other("保存请求已过期"));
        }
        let pending = self.pending.take().unwrap();
        // Serialize cooperating Studio instances. Handles close on exit even
        // after an interruption. The empty lock is never used for recovery.
        let lock = File::options()
            .create(true)
            .truncate(false)
            .write(true)
            .open(self.root.join(".cvproj.lock"))?;
        lock.try_lock()
            .map_err(|_| io::Error::other("另一个窗口正在保存"))?;
        let data = read_file(&pending.temp, MAX_PROJECT)?
            .ok_or_else(|| io::Error::other("临时文件缺失"))?;
        if sha(&data) != pending.digest {
            return Err(io::Error::other("临时文件内容已变更"));
        }
        let target = self.root.join(PROJECT);
        let old = pending.baseline.as_deref();
        if let Some(original) = self.original(old)? {
            immutable(&self.root, &backup(&sha(&original)), &original)?;
            self.original(old)?;
            pending.temp.persist(&target)?;
        } else {
            pending.temp.persist_noclobber(&target)?;
        }
        verify(&target, &data)
    }

    pub fn deliver(
        &self,
        html: &[u8],
        hash: &str,
        source: &str,
        data: &[u8],
        proof: &str,
    ) -> io::Result<PathBuf> {
        if data.is_empty() || data.len() > MAX_HTML + 2 * MAX_PROJECT || sha(data) != proof {
            return Err(io::Error::other("内部记录不完整，停止导出"));
        }
        self.original(Some(source))?;
        immutable(&self.root, &format!("内部记录-{proof}.zip"), data)?;
        self.original(Some(source))?;
        self.export(html, hash)
    }

    fn export(&self, html: &[u8], hash: &str) -> io::Result<PathBuf> {
        if html.len() > MAX_HTML || html.is_empty() || sha(html) != hash {
            return Err(io::Error::other("导出内容与预览不一致或超过 16 MiB"));
        }
        immutable(
            &self.root,
            &format!("DEMO-ARCH-001-{}.html", &hash[..16]),
            html,
        )
    }
}
#[cfg(test)]
mod tests {
    use super::*;

    fn prepare() -> (tempfile::TempDir, Store) {
        let dir = tempfile::tempdir().unwrap();
        let mut store = Store::new(dir.path().to_owned());
        let entry = store.stage(b"original", None).unwrap();
        assert_eq!(entry.bytes, b"original");
        store.commit(&entry.ticket).unwrap();
        (dir, store)
    }

    #[test]
    fn staged_file_is_verified_then_replaced_with_a_byte_exact_backup() {
        let (dir, mut store) = prepare();
        let older = sha(b"original");
        let entry = store.stage(b"changed", Some(&older)).unwrap();
        assert_eq!(store.read().unwrap().unwrap(), b"original");
        store.commit(&entry.ticket).unwrap();
        assert_eq!(fs::read(dir.path().join(PROJECT)).unwrap(), b"changed");
        assert_eq!(
            fs::read(dir.path().join(backup(&older))).unwrap(),
            b"original"
        );
        assert!(store.commit(&entry.ticket).is_err());
    }

    #[test]
    fn bad_readback_stale_receipt_and_interruption_preserve_the_original() {
        let (dir, mut store) = prepare();
        let older = sha(b"original");
        let entry = store.stage(b"changed", Some(&older)).unwrap();
        fs::write(&store.pending.as_ref().unwrap().temp, b"corrupt").unwrap();
        assert!(store.commit(&entry.ticket).is_err());
        let retry = store.stage(b"try-again", Some(&older)).unwrap();
        assert!(store.commit(&entry.ticket).is_err());
        assert_ne!(retry.ticket, entry.ticket);
        drop(store);
        let store = Store::new(dir.path().to_owned());
        assert_eq!(store.read().unwrap().unwrap(), b"original");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 2);
    }

    #[test]
    fn external_edit_between_staging_and_commit_cannot_be_overwritten() {
        let (dir, mut store) = prepare();
        assert!(store.stage(b"attempt", None).is_err());
        let entry = store.stage(b"changed", Some(&sha(b"original"))).unwrap();
        fs::write(dir.path().join(PROJECT), b"changed outside").unwrap();
        assert!(store.commit(&entry.ticket).is_err());
        assert_eq!(store.read().unwrap().unwrap(), b"changed outside");
        assert!(store.stage(&vec![1; MAX_PROJECT + 1], None).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn read_and_write_reject_links() {
        let dir = tempfile::tempdir().unwrap();
        let secret = dir.path().join("unrelated");
        fs::write(&secret, b"leave alone").unwrap();
        std::os::unix::fs::symlink(&secret, dir.path().join(PROJECT)).unwrap();
        let mut store = Store::new(dir.path().to_owned());
        assert!(store.read().is_err());
        assert!(store
            .stage(b"overwrite", Some(&sha(b"leave alone")))
            .is_err());
        assert_eq!(fs::read(secret).unwrap(), b"leave alone");
    }

    #[test]
    fn conflicting_backup_cannot_be_overwritten() {
        let (dir, mut store) = prepare();
        let older = sha(b"original");
        let path = dir.path().join(backup(&older));
        fs::write(&path, b"keep").unwrap();
        let entry = store.stage(b"changed", Some(&older)).unwrap();
        assert!(store.commit(&entry.ticket).is_err());
        assert_eq!(store.read().unwrap().unwrap(), b"original");
        assert_eq!(fs::read(path).unwrap(), b"keep");
    }

    #[test]
    fn export_verifies_the_candidate_and_preserves_collisions() {
        let (_dir, store) = prepare();
        let html = b"<!doctype html><title>Standalone</title>";
        let hash = sha(html);
        assert!(store.export(html, &sha(b"wrong")).is_err());
        let path = store.export(html, &hash).unwrap();
        assert_eq!(fs::read(&path).unwrap(), html);
        assert_eq!(store.export(html, &hash).unwrap(), path);
        fs::write(&path, b"keep").unwrap();
        assert!(store.export(html, &hash).is_err());
        assert_eq!(fs::read(path).unwrap(), b"keep");
    }

    #[test]
    fn record_errors_and_stale_sources_prevent_any_html_write() {
        let (dir, store) = prepare();
        let html = b"<!doctype html>";
        let data = b"record";
        let source = sha(b"original");
        let proof = sha(data);
        let export = || store.deliver(html, &sha(html), &source, data, &proof);
        assert!(store
            .deliver(html, &sha(html), &sha(b"changed"), data, &proof)
            .is_err());
        assert!(store
            .deliver(html, &sha(html), &source, b"bad", &proof)
            .is_err());
        let record = dir.path().join(format!("内部记录-{proof}.zip"));
        fs::write(&record, b"keep").unwrap();
        assert!(export().is_err());
        assert!(!dir
            .path()
            .join(format!("DEMO-ARCH-001-{}.html", &sha(html)[..16]))
            .exists());
        assert_eq!(fs::read(&record).unwrap(), b"keep");
        let good = b"new record";
        let path = store
            .deliver(html, &sha(html), &source, good, &sha(good))
            .unwrap();
        assert_eq!(fs::read(path).unwrap(), html);
        assert_eq!(
            fs::read(dir.path().join(format!("内部记录-{}.zip", sha(good)))).unwrap(),
            good
        );
    }
}
