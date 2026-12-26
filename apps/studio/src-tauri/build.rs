fn main() {
    let app = tauri_build::AppManifest::new().commands(&["probe_workspace"]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(app))
        .expect("build limited Studio permissions");
}
