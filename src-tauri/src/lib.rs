mod storage;
mod win32_overlay;

use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, State,
};
use win32_overlay::Hitbox;

struct HitboxState(Arc<Mutex<Hitbox>>);

#[derive(Default)]
struct OpenRequest(AtomicU8);

#[tauri::command]
fn take_open_request(state: State<'_, OpenRequest>) -> u8 {
    state.0.swap(0, Ordering::Relaxed)
}

fn open_cloud(app: &AppHandle) {
    open_with(app, 1);
}
fn open_with(app: &AppHandle, request: u8) {
    if let Some(window) = app.get_webview_window("main") {
        let main = window.clone();
        let _ = window.run_on_main_thread(move || {
            let _ = main.show();
            let _ = main.unminimize();
            win32_overlay::set_input_focusable(main.clone(), true);
            main.state::<OpenRequest>()
                .0
                .store(request, Ordering::Relaxed);
            let _ = main.emit("open-cloud", ());
        });
    }
}

#[cfg(windows)]
fn register_open_shortcut(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    use tauri_plugin_global_shortcut::{
        Builder, Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState,
    };

    let paste = Shortcut::new(
        Some(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SHIFT),
        Code::Space,
    );
    app.plugin(
        Builder::new()
            .with_handler(move |app, key, event| {
                if event.state() == ShortcutState::Pressed {
                    open_with(app, if key == &paste { 2 } else { 1 });
                }
            })
            .build(),
    )?;
    if let Err(err) = app.global_shortcut().register(paste) {
        eprintln!("Clipboard shortcut unavailable: {err}");
    }
    app.global_shortcut().register(Shortcut::new(
        Some(Modifiers::CONTROL | Modifiers::ALT),
        Code::Space,
    ))?;
    Ok(())
}

#[tauri::command]
fn update_cloud_hitbox(state: State<'_, HitboxState>, width: i32, height: i32) {
    if let Ok(mut guard) = state.0.lock() {
        *guard = Hitbox { width, height };
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let hitbox = Arc::new(Mutex::new(win32_overlay::SLIT_HITBOX));

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            open_cloud(app)
        }))
        .manage(HitboxState(hitbox.clone()))
        .manage(win32_overlay::DisplayPrefs::default())
        .manage(OpenRequest::default())
        .manage(storage::StoreLock::default())
        .invoke_handler(tauri::generate_handler![
            win32_overlay::monitors,
            win32_overlay::select_monitor,
            win32_overlay::startup,
            take_open_request,
            update_cloud_hitbox,
            win32_overlay::is_fullscreen_hidden,
            win32_overlay::set_input_focusable,
            win32_overlay::set_capture_excluded,
            storage::export_backup,
            storage::load_store,
            storage::save_store,
        ])
        .setup(move |app| {
            #[cfg(windows)]
            let open_label = match register_open_shortcut(app.handle()) {
                Ok(()) => "打开流体云（Ctrl + Alt + 空格）",
                Err(error) => {
                    eprintln!("Could not register Ctrl+Alt+Space: {error}");
                    "打开流体云（快捷键不可用）"
                }
            };
            #[cfg(not(windows))]
            let open_label = "打开流体云";

            let open_item = MenuItem::with_id(app, "open", open_label, true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出流体云", true, None::<&str>)?;
            let half = MenuItem::with_id(app, "half", "隐藏 30 分钟", true, None::<&str>)?;
            let hour = MenuItem::with_id(app, "hour", "隐藏 1 小时", true, None::<&str>)?;
            let tomorrow = MenuItem::with_id(app, "tomorrow", "隐藏至明天", true, None::<&str>)?;
            let hide = MenuItem::with_id(app, "hide", "隐藏至手动打开", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[&open_item, &half, &hour, &tomorrow, &hide, &quit_item],
            )?;

            let mut tray =
                TrayIconBuilder::new()
                    .menu(&menu)
                    .on_menu_event(|app, event| match event.id.as_ref() {
                        "open" => open_cloud(app),
                        id @ ("half" | "hour" | "tomorrow" | "hide") => {
                            let _ = app.emit("hide-cloud", id);
                        }
                        "quit" => app.exit(0),
                        _ => {}
                    });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            if let Some(win) = app.get_webview_window("main") {
                win32_overlay::init_overlay(app.handle().clone(), win.clone(), hitbox.clone());
                win.show()?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
