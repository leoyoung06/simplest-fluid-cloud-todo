use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

#[derive(Clone, Copy, Debug, Default)]
pub struct Hitbox {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[cfg(windows)]
mod win_impl {
    use super::Hitbox;
    use windows::Win32::Foundation::{HWND, POINT, RECT};
    use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetCursorPos, GetForegroundWindow, GetWindowLongPtrW, GetWindowRect, ScreenToClient,
        SetWindowDisplayAffinity, SetWindowLongPtrW, GWL_EXSTYLE, WDA_EXCLUDEFROMCAPTURE, WDA_NONE,
        WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_EX_TRANSPARENT,
    };

    pub fn apply_base_styles(hwnd_raw: isize) {
        unsafe {
            let hwnd = HWND(hwnd_raw as *mut _);
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let next = ex
                | (WS_EX_NOACTIVATE.0 as isize)
                | (WS_EX_TOOLWINDOW.0 as isize)
                | (WS_EX_TOPMOST.0 as isize)
                | (WS_EX_TRANSPARENT.0 as isize);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next);
        }
    }

    pub fn set_click_through(hwnd_raw: isize, transparent: bool) {
        unsafe {
            let hwnd = HWND(hwnd_raw as *mut _);
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let flag = WS_EX_TRANSPARENT.0 as isize;
            let next = if transparent { ex | flag } else { ex & !flag };
            if next != ex {
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next);
            }
        }
    }

    pub fn set_focusable(hwnd_raw: isize, focusable: bool) {
        unsafe {
            let hwnd = HWND(hwnd_raw as *mut _);
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let flag = WS_EX_NOACTIVATE.0 as isize;
            let next = if focusable { ex & !flag } else { ex | flag };
            if next != ex {
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next);
            }
        }
    }

    pub fn set_capture_excluded(hwnd_raw: isize, excluded: bool) {
        unsafe {
            let hwnd = HWND(hwnd_raw as *mut _);
            let _ = SetWindowDisplayAffinity(
                hwnd,
                if excluded { WDA_EXCLUDEFROMCAPTURE } else { WDA_NONE },
            );
        }
    }

    pub fn is_cursor_inside_hitbox(hwnd_raw: isize, box_rect: Hitbox, scale: f64) -> bool {
        unsafe {
            let hwnd = HWND(hwnd_raw as *mut _);
            let mut pt = POINT::default();
            if GetCursorPos(&mut pt).is_err() {
                return false;
            }
            if !ScreenToClient(hwnd, &mut pt).as_bool() {
                return false;
            }
            let lx = (pt.x as f64 / scale) as i32;
            let ly = (pt.y as f64 / scale) as i32;
            lx >= box_rect.x
                && lx <= box_rect.x + box_rect.width
                && ly >= box_rect.y
                && ly <= box_rect.y + box_rect.height
        }
    }

    pub fn is_foreground_fullscreen(self_hwnd_raw: isize) -> bool {
        unsafe {
            let fg = GetForegroundWindow();
            if fg.0.is_null() || fg.0 as isize == self_hwnd_raw {
                return false;
            }
            let mut fg_rect = RECT::default();
            if GetWindowRect(fg, &mut fg_rect).is_err() {
                return false;
            }
            let mon = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
            let mut info = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            if !GetMonitorInfoW(mon, &mut info).as_bool() {
                return false;
            }
            fg_rect.left <= info.rcMonitor.left
                && fg_rect.top <= info.rcMonitor.top
                && fg_rect.right >= info.rcMonitor.right
                && fg_rect.bottom >= info.rcMonitor.bottom
        }
    }
}

pub fn init_overlay(app: AppHandle, window: WebviewWindow, hitbox: Arc<Mutex<Hitbox>>) {
    #[cfg(windows)]
    {
        if let Ok(hwnd) = window.hwnd() {
            let hwnd_raw = hwnd.0 as isize;
            win_impl::apply_base_styles(hwnd_raw);

            // Position top-center on primary monitor
            if let Ok(Some(monitor)) = window.primary_monitor() {
                let size = monitor.size();
                let scale = monitor.scale_factor();
                let win_w = 440.0 * scale;
                let x = ((size.width as f64 - win_w) / 2.0) as i32;
                let _ = window.set_position(tauri::Position::Physical(tauri::PhysicalPosition { x, y: 0 }));
            }

            thread::spawn(move || {
                let mut last_transparent = true;
                let mut last_fullscreen = false;

                loop {
                    thread::sleep(Duration::from_millis(32));
                    let Some(win) = app.get_webview_window("main") else {
                        break;
                    };
                    let scale = win.scale_factor().unwrap_or(1.0);
                    let current_box = *hitbox.lock().unwrap();
                    let inside = win_impl::is_cursor_inside_hitbox(hwnd_raw, current_box, scale);
                    let want_transparent = !inside;

                    if want_transparent != last_transparent {
                        win_impl::set_click_through(hwnd_raw, want_transparent);
                        last_transparent = want_transparent;
                    }

                    let fs = win_impl::is_foreground_fullscreen(hwnd_raw);
                    if fs != last_fullscreen {
                        let _ = app.emit("fullscreen-changed", fs);
                        last_fullscreen = fs;
                    }
                }
            });
        }
    }
}

#[tauri::command]
pub fn set_input_focusable(window: WebviewWindow, focusable: bool) {
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        win_impl::set_focusable(hwnd.0 as isize, focusable);
    }
    let _ = (window, focusable);
}

#[tauri::command]
pub fn set_capture_excluded(window: WebviewWindow, excluded: bool) {
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        win_impl::set_capture_excluded(hwnd.0 as isize, excluded);
    }
    let _ = (window, excluded);
}
