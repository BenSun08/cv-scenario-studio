#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]
mod files;
mod library;
use base64::prelude::*;
use std::sync::{Mutex, MutexGuard};

use std::{
    fs,
    io::{self, Write},
    path::PathBuf,
};
use tauri::{webview::NewWindowResponse, Manager, WebviewUrl, WebviewWindowBuilder};

const PROBE: &str = "中文路径验证.txt";
const SAMPLE: &str = "DEMO-ARCH-001 · 车外延时 5 秒";
const RUNTIME_HELP: &str = "未找到可用的 WebView2。请在获准且已有兼容运行时的电脑上使用轻量包，或联系管理员。程序不会联网安装。";

fn runtime_status(version: Option<&str>) -> Result<&str, &'static str> {
    version.filter(|v| !v.trim().is_empty()).ok_or(RUNTIME_HELP)
}

fn authorized(label: &str, key: &str, expected: &str) -> bool {
    label == "studio" && !expected.is_empty() && key == expected
}

fn editor_url(url: &tauri::Url) -> bool {
    matches!(
        (url.scheme(), url.host_str()),
        ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost"))
    ) && url.port().is_none()
        && matches!(url.path(), "/" | "/index.html")
}

fn navigation_url(url: &tauri::Url) -> bool {
    // WKWebView also asks about the sandboxed player's initial load.
    // Workspace commands still check editor_url, never this navigation rule.
    editor_url(url) || (cfg!(target_os = "macos") && url.as_str() == "about:srcdoc")
}

struct Workspace {
    root: PathBuf,
    key: String,
    store: Mutex<files::Store>,
    library: Mutex<Option<library::Library>>,
}

impl Workspace {
    fn new(dir: PathBuf) -> io::Result<Self> {
        if !dir.is_absolute() || dir.starts_with(std::env::current_exe()?.parent().unwrap()) {
            return Err(io::Error::other(
                "Choose an absolute workspace outside the program directory",
            ));
        }
        fs::create_dir_all(&dir)?;
        let root = dir.canonicalize()?;
        if root.starts_with(std::env::current_exe()?.canonicalize()?.parent().unwrap()) {
            return Err(io::Error::other("Choose a separate workspace"));
        }
        Ok(Self {
            library: Mutex::new(None),
            store: Mutex::new(files::Store::new(root.clone())),
            root,
            key: uuid::Uuid::new_v4().to_string(),
        })
    }

    fn probe(&self) -> io::Result<()> {
        let path = self.root.join(PROBE);
        if !path.try_exists()? {
            let mut file = tempfile::NamedTempFile::new_in(&self.root)?;
            file.write_all(SAMPLE.as_bytes())?;
            file.as_file().sync_all()?;
            file.persist_noclobber(&path)?;
        }
        let metadata = fs::symlink_metadata(&path)?;
        if !metadata.is_file()
            || metadata.len() != SAMPLE.len() as u64
            || fs::read(path)? != SAMPLE.as_bytes()
        {
            return Err(io::Error::other(
                "Cannot verify probe without overwriting an existing file",
            ));
        }
        Ok(())
    }

    fn editor_store(
        &self,
        webview: &tauri::Webview,
        key: &str,
    ) -> Result<MutexGuard<'_, files::Store>, String> {
        self.require_editor(webview, key)?;
        self.store.lock().map_err(|_| "请重启后重新读取工程".into())
    }

    fn require_editor(&self, webview: &tauri::Webview, key: &str) -> Result<(), String> {
        if authorized(webview.label(), key, &self.key)
            && webview.url().is_ok_and(|url| editor_url(&url))
        {
            return Ok(());
        }
        Err("当前窗口无工程权限".into())
    }
}

#[tauri::command]
fn order_library(
    webview: tauri::Webview,
    state: tauri::State<Workspace>,
    key: String,
    session: String,
    action: library::Action,
) -> Result<serde_json::Value, String> {
    state.require_editor(&webview, &key)?;
    let mut active = state.library.lock().map_err(|_| "请重启后重新读取订单库")?;
    action
        .run(&mut active, &state.root, &session)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn probe_workspace(
    webview: tauri::Webview,
    state: tauri::State<Workspace>,
    key: String,
) -> Result<String, String> {
    state.require_editor(&webview, &key)?;
    state.probe().map_err(|e| e.to_string())?;
    Ok(state.root.join(PROBE).display().to_string())
}

#[tauri::command]
fn read_project(
    webview: tauri::Webview,
    state: tauri::State<Workspace>,
    key: String,
) -> Result<Option<String>, String> {
    let store = state.editor_store(&webview, &key)?;
    Ok(store
        .read()
        .map_err(|e| e.to_string())?
        .map(|data| BASE64_STANDARD.encode(data)))
}

#[tauri::command]
fn stage_project(
    webview: tauri::Webview,
    state: tauri::State<Workspace>,
    key: String,
    payload: String,
    baseline: Option<String>,
) -> Result<[String; 2], String> {
    let mut store = state.editor_store(&webview, &key)?;
    if payload.len() > files::MAX_PROJECT.div_ceil(3) * 4 {
        return Err("工程体积超限".into());
    }
    let bytes = BASE64_STANDARD
        .decode(payload)
        .map_err(|_| "工程数据损坏")?;
    let entry = store
        .stage(&bytes, baseline.as_deref())
        .map_err(|e| e.to_string())?;
    Ok([entry.ticket, BASE64_STANDARD.encode(entry.bytes)])
}

#[tauri::command]
fn commit_project(
    webview: tauri::Webview,
    state: tauri::State<Workspace>,
    key: String,
    ticket: String,
) -> Result<String, String> {
    let mut store = state.editor_store(&webview, &key)?;
    Ok(BASE64_STANDARD.encode(store.commit(&ticket).map_err(|e| e.to_string())?))
}

#[tauri::command]
fn write_export(
    webview: tauri::Webview,
    state: tauri::State<Workspace>,
    key: String,
    html: String,
    digest: String,
    archive: [String; 3],
) -> Result<String, String> {
    let store = state.editor_store(&webview, &key)?;
    let [source, proof, payload] = archive;
    if payload.len() > 28 * 1024 * 1024 {
        return Err("内部记录体积超限".into());
    }
    let record = BASE64_STANDARD
        .decode(payload)
        .map_err(|_| "记录数据损坏")?;
    let path = store
        .deliver(html.as_bytes(), &digest, &source, &record, &proof)
        .map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

fn launch() -> tauri::Result<()> {
    // srcdoc inherits the editor policy. Pin the scripts and styles of both
    // player templates plus the fixed diagnostic script.
    let mut context = tauri::generate_context!();
    let hashes: Vec<&str> = include_str!("../../dist/preview-csp.txt").lines().collect();
    assert_eq!(hashes.len(), 5);
    for hash in &hashes {
        assert!(
            hash.starts_with("sha256-")
                && BASE64_STANDARD
                    .decode(&hash[7..])
                    .is_ok_and(|value| value.len() == 32)
        );
    }
    let Some(tauri::utils::config::Csp::Policy(policy)) =
        &mut context.config_mut().app.security.csp
    else {
        panic!("Required content security policy missing");
    };
    for (name, hash) in [
        "script-src",
        "style-src",
        "script-src",
        "script-src",
        "style-src",
    ]
    .into_iter()
    .zip(hashes)
    {
        let directive = format!("{name} 'self'");
        assert!(policy.contains(&directive));
        *policy = policy.replace(&directive, &format!("{directive} '{hash}'"));
    }
    tauri::Builder::default()
        .setup(|app| {
            let mut args = std::env::args_os().skip(1);
            let legacy = std::env::args_os().any(|a| a == "--m2");
            let path = match args.next() {
                Some(flag) if flag == "--workspace" => PathBuf::from(args.next().ok_or("Missing workspace path")?),
                _ => app.path().document_dir()?.join(if legacy { "CV Scenario Studio M2" } else { "CV Scenario Studio" }),
            };
            let session = Workspace::new(path)?;
            // WebView2 also runs initialization scripts in subframes. Never grant the
            // editor key to a sandboxed document, even if an IPC shim is present.
            let init = format!(
                "if (window === top && ['tauri://localhost','http://tauri.localhost','https://tauri.localhost'].includes(location.protocol + '//' + location.host)) {{ Object.defineProperty(window, '__CV_EDITOR_KEY__', {{value:'{}'}}); Object.defineProperty(window, '__CV_M2__', {{value:{legacy}}}); }}",
                session.key
            );
            app.manage(session);
            WebviewWindowBuilder::new(app, "studio", WebviewUrl::App("index.html".into()))
                .title(if legacy { "CV Scenario Studio · M2" } else { "CV Scenario Studio · M5" })
                .inner_size(1366., 842.)
                .min_inner_size(860., 620.)
                .initialization_script(init)
                .on_navigation(navigation_url)
                .on_new_window(|_, _| NewWindowResponse::Deny)
                .on_download(|_, _| false)
                .build()?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<Workspace>();
                let guard = match state.library.try_lock() {
                    Ok(lib) => lib.as_ref().map(|active| active.guard).unwrap_or_default(),
                    Err(_) => { api.prevent_close(); return; }
                };
                if guard.busy {
                    api.prevent_close();
                } else if guard.dirty {
                    let answer = rfd::MessageDialog::new()
                        .set_title("CV Scenario Studio")
                        .set_description("还有未应用的输入或未保存的工程修改。确定放弃并退出？")
                        .set_buttons(rfd::MessageButtons::YesNo)
                        .show();
                    if answer != rfd::MessageDialogResult::Yes {
                        api.prevent_close();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![order_library, probe_workspace, read_project, stage_project, commit_project, write_export])
        .run(context)
}

fn main() {
    let probe = std::env::args_os()
        .nth(1)
        .is_some_and(|flag| flag == "--check-runtime");
    let invalid_runtime = std::env::var_os("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER")
        .is_some_and(|dir| !PathBuf::from(dir).join("msedgewebview2.exe").is_file());
    let version = if invalid_runtime {
        None
    } else {
        tauri::webview_version().ok()
    };
    let result = runtime_status(version.as_deref())
        .map_err(str::to_owned)
        .and_then(|_| {
            if probe {
                Ok(())
            } else {
                launch().map_err(|err| err.to_string())
            }
        });
    if let Err(message) = result {
        if !probe {
            rfd::MessageDialog::new()
                .set_title("CV Scenario Studio")
                .set_level(rfd::MessageLevel::Error)
                .set_description(&message)
                .show();
        }
        std::process::exit(2);
    }
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_editor_can_use_the_private_channel() {
        assert!(authorized("studio", "secret", "secret"));
        assert!(!authorized("preview", "secret", "secret"));
        assert!(!authorized("studio", "", "secret"));
        assert!(!authorized("studio", "other", "secret"));
        assert!(editor_url(
            &"http://tauri.localhost/index.html".parse().unwrap()
        ));
        assert!(!editor_url(
            &"http://tauri.localhost.example/index.html".parse().unwrap()
        ));
        assert!(!editor_url(&"file:///private/example".parse().unwrap()));
    }

    #[test]
    fn embedded_player_navigation_never_grants_editor_authority() {
        for address in [
            "tauri://localhost/",
            "http://tauri.localhost/index.html",
            "https://tauri.localhost/",
        ] {
            let url = address.parse().unwrap();
            assert!(navigation_url(&url));
            assert!(editor_url(&url));
        }
        let guest = "about:srcdoc".parse().unwrap();
        assert!(!editor_url(&guest));
        assert_eq!(navigation_url(&guest), cfg!(target_os = "macos"));
        for address in [
            "about:blank",
            "about:srcdoc#other",
            "about:srcdoc?target=other",
            "about:srcdoc/child",
            "tauri://localhost/preview.html",
            "https://tauri.localhost.example/",
            "file:///private/example",
            "data:text/plain,example",
        ] {
            let url = address.parse().unwrap();
            assert!(!navigation_url(&url), "{address}");
            assert!(!editor_url(&url), "{address}");
        }
    }

    #[test]
    fn chinese_workspace_survives_reopen_and_preserves_existing_data() {
        let root = tempfile::tempdir().unwrap();
        let dir = root.path().join("订单 试验");
        let workspace = Workspace::new(dir.clone()).unwrap();
        workspace.probe().unwrap();
        Workspace::new(dir.clone()).unwrap().probe().unwrap();
        let path = dir.join(PROBE);
        assert_eq!(std::fs::read_to_string(&path).unwrap(), SAMPLE);
        std::fs::write(&path, "保留").unwrap();
        assert!(workspace.probe().is_err());
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "保留");
    }

    #[test]
    fn missing_runtime_gives_offline_recovery_guidance() {
        assert!(runtime_status(None).unwrap_err().contains("WebView2"));
        assert!(runtime_status(Some("")).is_err());
        assert!(runtime_status(Some("145.0.1.2")).is_ok());
    }
}
