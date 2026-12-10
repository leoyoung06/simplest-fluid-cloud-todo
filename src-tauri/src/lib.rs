mod storage;
mod win32_overlay;

use std::sync::{Arc, Mutex};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Manager, State,
};
use win32_overlay::Hitbox;

struct HitboxState(Arc<Mutex<Hitbox>>);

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
        .manage(HitboxState(hitbox.clone()))
        .invoke_handler(tauri::generate_handler![
            update_cloud_hitbox,
            win32_overlay::set_input_focusable,
            win32_overlay::set_capture_excluded,
            storage::load_store,
            storage::save_store,
        ])
        .setup(move |app| {
            let quit_item = MenuItem::with_id(app, "quit", "退出流体云", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&quit_item])?;

            TrayIconBuilder::new()
                .menu(&menu)
                .on_menu_event(|app, event| {
                    if event.id.as_ref() == "quit" {
                        app.exit(0);
                    }
                })
                .build(app)?;

            if let Some(win) = app.get_webview_window("main") {
                win32_overlay::init_overlay(app.handle().clone(), win, hitbox.clone());
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
