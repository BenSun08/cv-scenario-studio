fn main() {
    let app = tauri_build::AppManifest::new().commands(&[
        "probe_workspace",
        "read_project",
        "order_library",
        "stage_project",
        "commit_project",
        "write_export",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(app))
        .expect("build limited Studio permissions");
}
