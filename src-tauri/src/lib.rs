mod storage;
mod win32_overlay;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, State,
};
use win32_overlay::Hitbox;

struct HitboxState(Arc<Mutex<Hitbox>>);

#[derive(Default)]
struct OpenRequest(AtomicBool);

#[tauri::command]
fn take_open_request(state: State<'_, OpenRequest>) -> bool {
    state.0.swap(false, Ordering::Relaxed)
}

fn open_cloud(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let main = window.clone();
        let _ = window.run_on_main_thread(move || {
            let _ = main.show();
            let _ = main.unminimize();
            win32_overlay::set_input_focusable(main.clone(), true);
            main.state::<OpenRequest>().0.store(true, Ordering::Relaxed);
            let _ = main.emit("open-cloud", ());
        });
    }
}

#[cfg(windows)]
fn register_open_shortcut(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    use tauri_plugin_global_shortcut::{
        Builder, Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState,
    };

    app.plugin(
        Builder::new()
            .with_handler(|app, _, event| {
                if event.state() == ShortcutState::Pressed {
                    open_cloud(app);
                }
            })
            .build(),
    )?;
    app.global_shortcut().register(Shortcut::new(
        Some(Modifiers::CONTROL | Modifiers::ALT),
        Code::Space,
    ))?;
    Ok(())
}

#[tauri::command]
fn update_cloud_hitbox(state: State<'_, HitboxState>, x: i32, y: i32, width: i32, height: i32) {
    if let Ok(mut guard) = state.0.lock() {
        *guard = Hitbox { x, y, width, height };
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let hitbox = Arc::new(Mutex::new(Hitbox {
        x: 150,
        y: 4,
        width: 140,
        height: 24,
    }));

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| open_cloud(app)))
        .manage(HitboxState(hitbox.clone()))
        .manage(OpenRequest::default())
        .manage(storage::StoreLock::default())
        .invoke_handler(tauri::generate_handler![
            take_open_request,
            update_cloud_hitbox,
            win32_overlay::is_fullscreen_hidden,
            win32_overlay::set_input_focusable,
            win32_overlay::set_capture_excluded,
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
            let menu = Menu::with_items(app, &[&open_item, &quit_item])?;

            let mut tray = TrayIconBuilder::new()
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => open_cloud(app),
                    "quit" => app.exit(0),
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            if let Some(win) = app.get_webview_window("main") {
                win32_overlay::init_overlay(app.handle().clone(), win, hitbox.clone());
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
