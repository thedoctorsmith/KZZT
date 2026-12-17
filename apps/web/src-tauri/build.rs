fn main() {
    // App commands callable by the KZZT site: a remote page only reaches an app command
    // if a permission names it (capabilities/default.json), otherwise Tauri silently refuses it.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "save_code_file",
            "ptt_set_shortcut",
            "relaunch_app",
        ]),
    ))
    .expect("échec de tauri-build");
}
