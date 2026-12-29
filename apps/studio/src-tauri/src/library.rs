//! Studio project storage. The webview names a logical area and one leaf.
//! Folder selection stays on the native side. No extraction or path API.
use crate::files::{immutable, read_file, sha, verify};
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File},
    io::{self, Write},
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};
use tempfile::TempPath;
use uuid::Uuid;

mod bridge;
#[cfg(test)]
mod tests;
pub use bridge::Action;

pub const LIMIT: usize = 128 * 1024 * 1024;
const SETTINGS: &str = "cv-settings.json";
const TEMP: &str = ".saving-";
const DIRECTORIES: [&str; 4] = ["orders", "backups", "recovery", "exchange"];

#[derive(Copy, Clone, Deserialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Area {
    Orders,
    Unfinished,
    UnfinishedRecovery,
    UnfinishedExchange,
    Backups,
    Recovery,
    Exchange,
    Archive,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(deny_unknown_fields)]
struct Settings {
    version: u8,
    exports: String,
    archive: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            version: 1,
            exports: "exports".into(),
            archive: "archive".into(),
        }
    }
}

fn valid_name(name: &str) -> bool {
    let upper = name.to_uppercase();
    !name.is_empty()
        && name.len() <= 200
        && name.trim() == name
        && name
            .chars()
            .all(|c| c.is_alphanumeric() || " -_".contains(c))
        && !matches!(upper.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        && !["COM", "LPT"].iter().any(|s| {
            upper
                .strip_prefix(s)
                .is_some_and(|n| n.chars().count() == 1 && "0123456789¹²³".contains(n))
        })
}

fn linked(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return true;
        }
    }
    meta.is_symlink()
}

fn check_dir(dir: &Path) -> io::Result<()> {
    let meta = fs::symlink_metadata(dir)?;
    if !meta.is_dir() || linked(&meta) || dir.canonicalize()? != dir {
        return Err(io::Error::other("工作区已移动或包含链接，请重新选择"));
    }
    Ok(())
}

fn check_file(path: &Path) -> io::Result<()> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.is_file() && !linked(&meta) => Ok(()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        _ => Err(io::Error::other("拒绝链接或非普通文件")),
    }
}

#[cfg(unix)]
fn available(dir: &Path) -> io::Result<u64> {
    let stats = rustix::fs::statvfs(dir)?;
    Ok(stats.f_bavail.saturating_mul(stats.f_frsize))
}

#[cfg(windows)]
fn available(dir: &Path) -> io::Result<u64> {
    use std::os::windows::ffi::OsStrExt;
    use std::ptr::null_mut;
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let path: Vec<_> = dir.as_os_str().encode_wide().chain([0]).collect();
    let mut bytes = 0;
    // SAFETY: path is a live, NUL-terminated Windows path, bytes is a
    // writable u64 and the two optional outputs are unused.
    if unsafe { GetDiskFreeSpaceExW(path.as_ptr(), &mut bytes, null_mut(), null_mut()) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(bytes)
}

struct Pending {
    ticket: String,
    temp: TempPath,
    area: Area,
    name: String,
    digest: String,
    baseline: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    name: String,
    modified: u64,
    bytes: u64,
    blocked: bool,
}

#[derive(Clone, Copy, Default)]
pub struct Guard {
    sequence: u64,
    pub busy: bool,
    pub dirty: bool,
}

pub struct Library {
    pub guard: Guard,
    root: PathBuf,
    id: String,
    settings: Settings,
    pending: Option<Pending>,
}

impl Library {
    pub fn open(root: &Path) -> io::Result<Self> {
        let root = root.canonicalize()?;
        let exe = std::env::current_exe()?.canonicalize()?;
        if root.starts_with(exe.parent().unwrap()) || exe.starts_with(&root) {
            return Err(io::Error::other("请将程序与工作区分开存放"));
        }
        check_dir(&root)?;
        let path = root.join(SETTINGS);
        check_file(&path)?;
        let settings = match read_file(&path, 4096)? {
            Some(raw) => serde_json::from_slice(&raw)?,
            None => Settings::default(),
        };
        let lib = Self {
            root,
            id: Uuid::new_v4().to_string(),
            settings,
            pending: None,
            guard: Guard::default(),
        };
        lib.prepare(&lib.settings)?;
        Ok(lib)
    }

    fn prepare(&self, settings: &Settings) -> io::Result<()> {
        check_dir(&self.root)?;
        let names = [&settings.exports, &settings.archive];
        if settings.version != 1
            || settings.exports.to_lowercase() == settings.archive.to_lowercase()
            || names
                .iter()
                .any(|s| !valid_name(s) || DIRECTORIES.contains(&s.to_lowercase().as_str()))
        {
            return Err(io::Error::other("请使用不同的工作区子目录名"));
        }
        for name in DIRECTORIES.into_iter().chain(names.map(String::as_str)) {
            let dir = self.root.join(name);
            if !dir.try_exists()? {
                fs::create_dir(&dir)?;
            }
            check_dir(&dir)?;
        }
        Ok(())
    }

    fn lock(&self) -> io::Result<File> {
        check_dir(&self.root)?;
        let path = self.root.join(".studio.lock");
        check_file(&path)?;
        let lock = File::options()
            .create(true)
            .truncate(false)
            .read(true)
            .write(true)
            .open(path)?;
        lock.try_lock()
            .map_err(|_| io::Error::other("工作区已锁定，请稍后重试或另存"))?;
        Ok(lock)
    }

    fn configure(&mut self, exports: String, archive: String) -> io::Result<()> {
        let _lock = self.lock()?;
        let settings = Settings {
            version: 1,
            exports,
            archive,
        };
        let path = self.root.join(SETTINGS);
        check_file(&path)?;
        let old = read_file(&path, 4096)?;
        if old
            .as_deref()
            .map(serde_json::from_slice::<Settings>)
            .transpose()?
            .unwrap_or_default()
            != self.settings
        {
            return Err(io::Error::other("设置已更新，请重新选择工作区"));
        }
        self.prepare(&settings)?;
        let mut temp = tempfile::NamedTempFile::new_in(&self.root)?;
        let data = serde_json::to_vec_pretty(&settings)?;
        temp.write_all(&data)?;
        temp.as_file().sync_all()?;
        let temp = temp.into_temp_path();
        verify(&temp, &data)?;
        if old.is_some() {
            temp.persist(path)?;
        } else {
            temp.persist_noclobber(path)?;
        }
        self.settings = settings;
        Ok(())
    }

    fn dir(&self, area: Area) -> io::Result<PathBuf> {
        check_dir(&self.root)?;
        let dir = self.root.join(match area {
            Area::Orders | Area::Unfinished => "orders",
            Area::Backups => "backups",
            Area::Recovery | Area::UnfinishedRecovery => "recovery",
            Area::Exchange | Area::UnfinishedExchange => "exchange",
            Area::Archive => &self.settings.archive,
        });
        check_dir(&dir)?;
        Ok(dir)
    }

    fn path(&self, area: Area, name: &str) -> io::Result<PathBuf> {
        let stem = match area {
            Area::Unfinished | Area::UnfinishedRecovery | Area::UnfinishedExchange => name
                .strip_prefix(TEMP)
                .and_then(|s| s.strip_suffix(".cvproj")),
            Area::Archive => name.strip_suffix(".cvarchive.json"),
            _ => name.strip_suffix(".cvproj"),
        };
        if !stem.is_some_and(valid_name) {
            return Err(io::Error::other("文件名不受支持"));
        }
        let path = self.dir(area)?.join(name);
        check_file(&path)?;
        Ok(path)
    }

    fn list(&self, area: Area) -> io::Result<Vec<Entry>> {
        let mut result = vec![];
        for item in fs::read_dir(self.dir(area)?)? {
            let item = item?;
            let name = item.file_name().to_string_lossy().into_owned();
            let ext = if area == Area::Archive {
                ".cvarchive.json"
            } else {
                ".cvproj"
            };
            if !name.to_lowercase().ends_with(ext)
                || matches!(
                    area,
                    Area::Unfinished | Area::UnfinishedRecovery | Area::UnfinishedExchange
                ) != name.starts_with(TEMP)
            {
                continue;
            }
            let meta = fs::symlink_metadata(item.path())?;
            let modified = meta
                .modified()?
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64;
            let blocked = self.path(area, &name).is_err() || meta.len() > LIMIT as u64;
            result.push(Entry {
                name,
                modified,
                bytes: meta.len(),
                blocked,
            });
        }
        Ok(result)
    }

    fn read(&self, area: Area, name: &str) -> io::Result<Vec<u8>> {
        let limit = if area == Area::Archive { 65536 } else { LIMIT };
        read_file(&self.path(area, name)?, limit)?
            .ok_or_else(|| io::Error::other("文件已移动，请刷新订单库"))
    }

    fn original(
        &self,
        area: Area,
        name: &str,
        baseline: &Option<String>,
    ) -> io::Result<Option<Vec<u8>>> {
        let bytes = read_file(&self.path(area, name)?, LIMIT)?;
        if bytes.as_deref().map(sha) != *baseline {
            return Err(io::Error::other("原件已变更，请比较后另存"));
        }
        Ok(bytes)
    }

    fn stage(
        &mut self,
        area: Area,
        name: &str,
        bytes: &[u8],
        baseline: Option<String>,
    ) -> io::Result<(String, Vec<u8>)> {
        let free = available(&self.dir(area)?)?;
        self.stage_checked(area, name, bytes, baseline, free)
    }

    fn stage_checked(
        &mut self,
        area: Area,
        name: &str,
        bytes: &[u8],
        baseline: Option<String>,
        free: u64,
    ) -> io::Result<(String, Vec<u8>)> {
        if bytes.is_empty()
            || bytes.len() > LIMIT
            || !(area == Area::Orders
                || baseline.is_none() && matches!(area, Area::Recovery | Area::Exchange))
        {
            return Err(io::Error::other("不可写入此位置或文件体积超限"));
        }
        let old = self.original(area, name, &baseline)?;
        if (bytes.len() + old.as_ref().map_or(0, Vec::len)) as u64 > free {
            return Err(io::Error::other("磁盘空间不足，请另存到其他工作区"));
        }
        let mut out = tempfile::Builder::new()
            .prefix(TEMP)
            .suffix(".cvproj")
            .tempfile_in(self.dir(area)?)?;
        out.write_all(bytes)?;
        out.as_file().sync_all()?;
        let temp = out.into_temp_path();
        let checked = verify(&temp, bytes)?;
        let ticket = Uuid::new_v4().to_string();
        self.pending = Some(Pending {
            ticket: ticket.clone(),
            temp,
            area,
            name: name.into(),
            digest: sha(bytes),
            baseline,
        });
        Ok((ticket, checked))
    }

    // Only a validated, read-back snapshot gets a commit request from Studio.
    fn commit(&mut self, ticket: &str) -> io::Result<Vec<u8>> {
        if self.pending.as_ref().is_none_or(|p| p.ticket != ticket) {
            return Err(io::Error::other("保存请求已过期"));
        }
        let _lock = self.lock()?;
        let p = self.pending.take().unwrap();
        let target = self.path(p.area, &p.name)?;
        check_file(&p.temp)?;
        let data = read_file(&p.temp, LIMIT)?.ok_or_else(|| io::Error::other("临时文件缺失"))?;
        if sha(&data) != p.digest {
            return Err(io::Error::other("临时文件内容已变更"));
        }
        if let Some(bytes) = self.original(p.area, &p.name, &p.baseline)? {
            let backup = format!("saved-{}.cvproj", sha(&bytes));
            self.path(Area::Backups, &backup)?;
            immutable(&self.dir(Area::Backups)?, &backup, &bytes)?;
            self.original(p.area, &p.name, &p.baseline)?;
            p.temp.persist(&target)?;
        } else {
            p.temp.persist_noclobber(&target)?;
        }
        verify(&target, &data)
    }
}
