use super::*;

fn workspace() -> (tempfile::TempDir, Library) {
    let dir = tempfile::tempdir().unwrap();
    let library = Library::open(dir.path()).unwrap();
    (dir, library)
}

const NAME: &str = "订单 01.cvproj";
fn write(lib: &mut Library, bytes: &[u8], previous: Option<String>) {
    let (ticket, staged) = lib.stage(Area::Orders, NAME, bytes, previous).unwrap();
    assert_eq!(bytes, staged);
    assert_eq!(lib.commit(&ticket).unwrap(), bytes);
}

#[test]
fn portable_settings_and_backups_survive_move_without_paths_into_old_workspace() {
    let parent = tempfile::tempdir().unwrap();
    let first = parent.path().join("工作区甲");
    let second = parent.path().join("搬迁后");
    fs::create_dir(&first).unwrap();
    let mut lib = Library::open(&first).unwrap();
    lib.configure("导出".into(), "历史归档".into()).unwrap();
    write(&mut lib, b"first", None);
    write(&mut lib, b"next", Some(sha(b"first")));
    drop(lib);
    fs::rename(first, &second).unwrap();
    let lib = Library::open(&second).unwrap();
    assert_eq!(lib.settings.exports, "导出");
    assert!(second.join("历史归档").is_dir());
    assert_eq!(lib.read(Area::Orders, NAME).unwrap(), b"next");
    assert_eq!(lib.list(Area::Backups).unwrap().len(), 1);
    let backup = lib.list(Area::Backups).unwrap().pop().unwrap();
    assert_eq!(lib.read(Area::Backups, &backup.name).unwrap(), b"first");
}

#[test]
fn recovery_and_exchange_are_create_only_and_do_not_replace_a_manual_save() {
    let (_dir, mut lib) = workspace();
    write(&mut lib, b"manual", None);
    for area in [Area::Recovery, Area::Exchange] {
        let (ticket, _) = lib.stage(area, NAME, b"recovery", None).unwrap();
        assert!(lib.commit("stale").is_err());
        lib.commit(&ticket).unwrap();
        assert!(lib.commit(&ticket).is_err());
        assert!(lib
            .stage(area, NAME, b"overwrite", Some(sha(b"recovery")))
            .is_err());
        assert!(lib.stage(area, NAME, b"overwrite", None).is_err());
    }
    let bytes = lib.read(Area::Recovery, NAME).unwrap();
    let (ticket, _) = lib
        .stage(Area::Orders, "restored.cvproj", &bytes, None)
        .unwrap();
    lib.commit(&ticket).unwrap();
    assert_eq!(lib.read(Area::Orders, NAME).unwrap(), b"manual");
    assert_eq!(
        lib.read(Area::Orders, "restored.cvproj").unwrap(),
        b"recovery"
    );
}

#[test]
fn after_interruption_a_flushed_temp_is_readable_but_never_promoted_on_open() {
    let (dir, mut lib) = workspace();
    write(&mut lib, b"first", None);
    let (ticket, _) = lib
        .stage(Area::Orders, NAME, b"draft", Some(sha(b"first")))
        .unwrap();
    // A killed process does not run TempPath's destructor.
    lib.pending.take().unwrap().temp.keep().unwrap();
    drop(lib);
    let mut other = Library::open(dir.path()).unwrap();
    assert!(other.commit(&ticket).is_err());
    let pending = other.list(Area::Unfinished).unwrap();
    assert_eq!(pending.len(), 1);
    assert_eq!(
        other.read(Area::Unfinished, &pending[0].name).unwrap(),
        b"draft"
    );
    assert_eq!(other.list(Area::Orders).unwrap().len(), 1);
    assert_eq!(other.read(Area::Orders, NAME).unwrap(), b"first");
}

#[test]
fn external_edit_corrupt_readback_lock_and_full_disk_never_destroy_the_original() {
    let (dir, mut lib) = workspace();
    write(&mut lib, b"first", None);
    let stage = |lib: &mut Library| {
        lib.stage(Area::Orders, NAME, b"draft", Some(sha(b"first")))
            .unwrap()
            .0
    };
    let ticket = stage(&mut lib);
    fs::write(&lib.pending.as_ref().unwrap().temp, b"corrupt").unwrap();
    assert!(lib.commit(&ticket).is_err());
    let ticket = stage(&mut lib);
    let lock = File::open(dir.path().join(".studio.lock")).unwrap();
    lock.try_lock().unwrap();
    assert!(lib.commit(&ticket).is_err());
    drop(lock);
    assert!(lib
        .stage_checked(Area::Orders, NAME, b"draft", Some(sha(b"first")), 7)
        .is_err());
    assert_eq!(lib.read(Area::Orders, NAME).unwrap(), b"first");
    let mut other = Library::open(dir.path()).unwrap();
    let ticket = stage(&mut lib);
    write(&mut other, b"concurrent", Some(sha(b"first")));
    assert!(lib.commit(&ticket).is_err());
    assert_eq!(lib.read(Area::Orders, NAME).unwrap(), b"concurrent");
}

#[test]
fn blocks_escaping_names_settings_and_unwritable_areas() {
    let (_dir, mut lib) = workspace();
    for name in [
        "../escape.cvproj",
        "A/B.cvproj",
        "C:drive.cvproj",
        "file.exe",
        "bad\\name.cvproj",
        ".saving-a.cvproj",
        "COM1.cvproj",
        "nul.cvproj",
        "A.cvproj:stream",
        "x .cvproj",
    ] {
        assert!(
            lib.stage(Area::Orders, name, b"bad", None).is_err(),
            "{name}"
        );
    }
    for name in [
        "../bad",
        "program/bin",
        "CON",
        "backups",
        "Archive",
        "orders",
        "RECOVERY",
    ] {
        assert!(
            lib.configure(name.into(), "archive".into()).is_err(),
            "{name}"
        );
    }
    for area in [Area::Archive, Area::Backups, Area::Unfinished] {
        assert!(lib.stage(area, NAME, b"bad", None).is_err());
    }
    assert!(Library::open(std::env::current_exe().unwrap().parent().unwrap()).is_err());
}

#[cfg(unix)]
#[test]
fn replacing_a_directory_with_a_link_or_substituting_a_file_never_escapes() {
    use std::os::unix::fs::symlink;
    let (dir, mut lib) = workspace();
    let other = tempfile::tempdir().unwrap();
    let original = other.path().join(NAME);
    fs::write(&original, "outside").unwrap();
    let orders = dir.path().join("orders");
    symlink(&original, orders.join(NAME)).unwrap();
    assert!(lib.read(Area::Orders, NAME).is_err());
    assert!(lib
        .stage(Area::Orders, NAME, b"overwrite", Some(sha(b"outside")))
        .is_err());
    fs::rename(&orders, dir.path().join("old")).unwrap();
    symlink(other.path(), orders).unwrap();
    assert!(lib.read(Area::Orders, NAME).is_err());
    assert!(lib
        .stage(Area::Orders, "new.cvproj", b"escape", None)
        .is_err());
    assert!(Library::open(dir.path()).is_err());
    assert_eq!(fs::read(original).unwrap(), b"outside");
}

#[test]
fn hard_exit_leaves_a_recoverable_file_for_a_distinct_workspace() {
    let key = "CV_TEST_ONLY_TERMINATE_AFTER_STAGE";
    if let Some(root) = std::env::var_os(key) {
        let mut lib = Library::open(Path::new(&root)).unwrap();
        lib.stage(Area::Orders, NAME, b"uncommitted", Some(sha(b"saved")))
            .unwrap();
        std::process::exit(77);
    }
    let (dir, mut lib) = workspace();
    write(&mut lib, b"saved", None);
    drop(lib);
    let status = std::process::Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "library::tests::hard_exit_leaves_a_recoverable_file_for_a_distinct_workspace",
        ])
        .env(key, dir.path())
        .status()
        .unwrap();
    assert_eq!(status.code(), Some(77));
    let lib = Library::open(dir.path()).unwrap();
    let unfinished = lib.list(Area::Unfinished).unwrap().pop().unwrap();
    let data = lib.read(Area::Unfinished, &unfinished.name).unwrap();
    let (_other, mut receiver) = workspace();
    write(&mut receiver, &data, None);
    assert_eq!(receiver.read(Area::Orders, NAME).unwrap(), b"uncommitted");
    assert_eq!(lib.read(Area::Orders, NAME).unwrap(), b"saved");
}

#[test]
fn interrupted_recovery_and_exchange_writes_can_be_found_and_read_as_copies() {
    let (dir, mut lib) = workspace();
    for area in [Area::Recovery, Area::Exchange] {
        lib.stage(area, NAME, b"latest", None).unwrap();
        lib.pending.take().unwrap().temp.keep().unwrap();
    }
    drop(lib);
    let lib = Library::open(dir.path()).unwrap();
    for kind in ["unfinishedRecovery", "unfinishedExchange"] {
        let area = serde_json::from_str::<Area>(&format!("\"{kind}\"")).unwrap();
        let rows = lib.list(area).unwrap();
        assert_eq!(rows.len(), 1);
        assert!(!rows[0].blocked);
        assert_eq!(lib.read(area, &rows[0].name).unwrap(), b"latest");
        assert!(lib.read(area, NAME).is_err());
    }
    assert!(lib.list(Area::Recovery).unwrap().is_empty());
    assert!(lib.list(Area::Exchange).unwrap().is_empty());
}
