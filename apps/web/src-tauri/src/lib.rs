use tauri::{
    Emitter, Manager,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use tauri_plugin_dialog::DialogExt;

/// Maximum size of a code file saved from the chat (5 MB).
const MAX_CODE_FILE_BYTES: usize = 5 * 1024 * 1024;

/// Saves a code snippet to disk.
///
/// The path is never provided by the web page: the native "Save as" dialog
/// is opened here, on the Rust side, and only the location picked by the user
/// is written. Returns `false` if the user cancels.
#[tauri::command]
async fn save_code_file(
    app: tauri::AppHandle,
    file_name: String,
    extension: String,
    content: String,
) -> Result<bool, String> {
    if content.len() > MAX_CODE_FILE_BYTES {
        return Err("Fichier trop volumineux (5 Mo maximum)".to_string());
    }

    // Suggested name: a file name only (no path separator or control character)
    let safe_name: String = file_name
        .chars()
        .filter(|c| !matches!(c, '/' | '\\' | ':' | '\0') && !c.is_control())
        .take(128)
        .collect();
    let safe_name = safe_name.trim().trim_start_matches('.').to_string();
    let safe_name = if safe_name.is_empty() {
        "code.txt".to_string()
    } else {
        safe_name
    };

    let ext: String = extension
        .trim_start_matches('.')
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .take(16)
        .collect();

    let mut dialog = app.dialog().file().set_file_name(&safe_name);
    if !ext.is_empty() {
        dialog = dialog.add_filter(
            format!("{} (*.{})", ext.to_uppercase(), ext),
            &[ext.as_str()],
        );
    }

    // Blocking call allowed: an async command does not run on the main thread
    let Some(selected) = dialog.blocking_save_file() else {
        return Ok(false);
    };
    let path = selected.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(true)
}

/// Push-to-talk key captured even outside the window.
///
/// The page cannot register global shortcuts itself: it asks here for a SINGLE
/// key (the previous one is removed), which stops a booby-trapped page from capturing the whole keyboard.
/// `None` removes the key. Press and release reach the page through the "kzzt-ptt" event.
#[tauri::command]
fn ptt_set_shortcut(app: tauri::AppHandle, accelerator: Option<String>) -> Result<(), String> {
    let shortcuts = app.global_shortcut();
    shortcuts.unregister_all().map_err(|e| e.to_string())?;
    let Some(accelerator) = accelerator else {
        return Ok(());
    };
    if accelerator.len() > 64 {
        return Err("Raccourci invalide".to_string());
    }
    shortcuts
        .on_shortcut(accelerator.as_str(), |app, _shortcut, event| {
            let state = if event.state == ShortcutState::Pressed {
                "Pressed"
            } else {
                "Released"
            };
            let _ = app.emit_to("main", "kzzt-ptt", state);
        })
        .map_err(|e| e.to_string())
}

/// Restarts the app (update). On macOS, Tauri relaunches with `open -n` while the old
/// instance is still running: the Dock then gives the new one a second icon. Here, a detached shell
/// waits for this process to end, then launches the app through LaunchServices (`open` without `-n`): it takes back
/// the pinned icon. Elsewhere, or if that launch fails, Tauri restart.
#[tauri::command]
fn relaunch_app(app: tauri::AppHandle) {
    #[cfg(target_os = "macos")]
    {
        use std::os::unix::process::CommandExt;
        use std::process::{Command, Stdio};
        // …/KZZT.app/Contents/MacOS/KZZT → …/KZZT.app
        let bundle = std::env::current_exe()
            .ok()
            .and_then(|exe| exe.ancestors().nth(3).map(|p| p.to_path_buf()))
            .filter(|p| p.extension().is_some_and(|ext| ext == "app"));
        if let Some(bundle) = bundle {
            // macOS 14+ (cooperative activation): an app launched by a background script stays
            // behind the other windows. The app, still in front, lets its next copy take its place.
            if let Some(mtm) = objc2_foundation::MainThreadMarker::new() {
                use objc2::runtime::NSObjectProtocol;
                let ns_app = objc2_app_kit::NSApplication::sharedApplication(mtm);
                if ns_app.respondsToSelector(objc2::sel!(
                    yieldActivationToApplicationWithBundleIdentifier:
                )) {
                    let id = objc2_foundation::NSString::from_str(&app.config().identifier);
                    ns_app.yieldActivationToApplicationWithBundleIdentifier(&id);
                }
            }
            // The path is passed as an argument ($0), never inside the script text.
            // --relaunched: the new copy brings itself to the front (see setup)
            let script = format!(
                "while kill -0 {} 2>/dev/null; do sleep 0.2; done; exec /usr/bin/open \"$0\" --args --relaunched",
                std::process::id()
            );
            let spawned = Command::new("/bin/sh")
                .arg("-c")
                .arg(script)
                .arg(&bundle)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .process_group(0)
                .spawn();
            if spawned.is_ok() {
                app.exit(0);
                return;
            }
        }
    }
    app.restart();
}

/// The window (no address bar) never leaves KZZT: an external page would be impossible to tell apart
/// from the app (fake sign-in screen). External links open in the browser (openExternal).
/// On macOS and Linux, this check also sees embedded frames: YouTube and Spotify players,
/// Cloudflare CAPTCHA, code execution frames (about:/blob:/data:).
fn is_allowed_navigation(url: &tauri::Url) -> bool {
    match url.scheme() {
        "about" | "blob" | "data" => true,
        "https" => matches!(
            url.host_str(),
            Some(
                "chat.example.org"
                    | "www.youtube-nocookie.com"
                    | "open.spotify.com"
                    | "challenges.cloudflare.com"
            )
        ),
        _ => false,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Linux: WebKitGTK's DMA-BUF rendering leaves the window white with NVIDIA drivers
    // (Wayland especially). Turned off before the window is created, unless the user chose otherwise.
    #[cfg(target_os = "linux")]
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        // SAFETY: very start of the program, no other thread reads the environment yet
        unsafe { std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1") };
    }

    tauri::Builder::default()
        // Must stay the first plugin: a 2nd launch (window hidden by the close button, then the Start menu
        // shortcut on Windows) shows the existing window again instead of opening a 2nd KZZT
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        // Push-to-talk: key captured even when the window is not in the foreground
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            save_code_file,
            ptt_set_shortcut,
            relaunch_app
        ])
        .on_window_event(|window, event| match event {
            tauri::WindowEvent::CloseRequested { api, .. } => {
                // Instead of destroying the app when the window closes, hide it (it stays active in the background)
                let _ = window.hide();
                api.prevent_close();
            }
            _ => {}
        })
        .setup(|app| {
            #[cfg(target_os = "macos")]
            {
                use objc2::AnyThread;
                use objc2_app_kit::{NSApplication, NSImage};
                use objc2_foundation::{MainThreadMarker, NSData};
                if let Some(mtm) = MainThreadMarker::new() {
                    let icon_bytes = include_bytes!("../icons/icon.png");
                    let data = NSData::with_bytes(icon_bytes);
                    let ns_image = NSImage::initWithData(NSImage::alloc(), &data);
                    if let Some(img) = ns_image {
                        let m_app = NSApplication::sharedApplication(mtm);
                        unsafe {
                            m_app.setApplicationIconImage(Some(&img));
                        }
                    }
                }
            }

            // Main window created here (create: false in tauri.conf.json) to configure WebKit before it is created
            let window_config = app
                .config()
                .app
                .windows
                .iter()
                .find(|w| w.label == "main")
                .ok_or("fenêtre main absente de tauri.conf.json")?
                .clone();
            #[allow(unused_mut)]
            let mut main_window =
                tauri::WebviewWindowBuilder::from_config(app.handle(), &window_config)?
                    .on_navigation(|url| {
                        let allowed = cfg!(debug_assertions) && url.host_str() == Some("localhost")
                            || is_allowed_navigation(url);
                        if !allowed {
                            log::warn!("Navigation bloquée hors de KZZT : {url}");
                        }
                        allowed
                    });
            // Mac: sound allowed without a prior click. Otherwise, when launched at login without a click, the page
            // never plays the inaudible sound that keeps it active and WebKit suspends it (frozen app, white screen).
            #[cfg(target_os = "macos")]
            if let Some(mtm) = objc2_foundation::MainThreadMarker::new() {
                use objc2_web_kit::{WKAudiovisualMediaTypes, WKWebViewConfiguration};
                let webview_config = unsafe { WKWebViewConfiguration::new(mtm) };
                unsafe {
                    webview_config
                        .setMediaTypesRequiringUserActionForPlayback(WKAudiovisualMediaTypes::None)
                };
                main_window = main_window.with_webview_configuration(webview_config);
            }
            main_window.build()?;

            // Relaunched after an update: come to the front (the previous copy yielded its place)
            #[cfg(target_os = "macos")]
            if std::env::args().any(|arg| arg == "--relaunched") {
                if let Some(mtm) = objc2_foundation::MainThreadMarker::new() {
                    use objc2::runtime::NSObjectProtocol;
                    let ns_app = objc2_app_kit::NSApplication::sharedApplication(mtm);
                    if ns_app.respondsToSelector(objc2::sel!(activate)) {
                        ns_app.activate();
                    } else {
                        #[allow(deprecated)]
                        ns_app.activateIgnoringOtherApps(true);
                    }
                }
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.set_focus();
                }
            }

            // System tray menu (taskbar / menu bar)
            let open_item = MenuItem::with_id(app, "open", "Afficher KZZT", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quitter", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&open_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _tray = tray_builder.build(app)?;

            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| match event {
            // On macOS: clicking the Dock icon shows the window again if it was hidden
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen { .. } => {
                if let Some(window) = app_handle.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
            _ => {}
        });
}
