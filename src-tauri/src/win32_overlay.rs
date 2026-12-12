use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

#[derive(Clone, Copy, Debug, Default)]
pub struct Hitbox {
    pub width: i32,
    pub height: i32,
}

pub const SLIT_HITBOX: Hitbox = Hitbox {
    width: 112,
    height: 14,
};

#[cfg(windows)]
mod win_impl {
    use super::{Hitbox, SLIT_HITBOX};
    use std::sync::Mutex;
    use windows::Win32::Foundation::{HWND, POINT, RECT};
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromWindow, ScreenToClient, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetClientRect, GetCursorPos, GetForegroundWindow, GetWindowLongPtrW,
        GetWindowRect, SetForegroundWindow, SetWindowDisplayAffinity, SetWindowLongPtrW,
        GWL_EXSTYLE, WDA_EXCLUDEFROMCAPTURE, WDA_NONE, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
        WS_EX_TOPMOST, WS_EX_TRANSPARENT,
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

    static PREVIOUS_FOREGROUND: Mutex<Option<isize>> = Mutex::new(None);

    pub fn set_focusable(hwnd_raw: isize, focusable: bool) {
        unsafe {
            let hwnd = HWND(hwnd_raw as *mut _);
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let flag = WS_EX_NOACTIVATE.0 as isize;
            let next = if focusable { ex & !flag } else { ex | flag };
            if next != ex {
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next);
            }
            let foreground = GetForegroundWindow();
            if focusable {
                if foreground != hwnd && !foreground.0.is_null() {
                    *PREVIOUS_FOREGROUND.lock().unwrap() = Some(foreground.0 as isize);
                }
                let _ = SetForegroundWindow(hwnd);
            } else {
                let previous = PREVIOUS_FOREGROUND.lock().unwrap().take();
                if let Some(previous) = previous.filter(|_| foreground == hwnd) {
                    let _ = SetForegroundWindow(HWND(previous as *mut _));
                }
            }
        }
    }

    pub fn set_capture_excluded(hwnd_raw: isize, excluded: bool) {
        unsafe {
            let hwnd = HWND(hwnd_raw as *mut _);
            let _ = SetWindowDisplayAffinity(
                hwnd,
                if excluded {
                    WDA_EXCLUDEFROMCAPTURE
                } else {
                    WDA_NONE
                },
            );
        }
    }

    pub fn is_cursor_inside_hitbox(hwnd_raw: isize, box_rect: Hitbox, scale: f64) -> bool {
        if box_rect.width <= 0 || box_rect.height <= 0 {
            return false;
        }
        unsafe {
            let hwnd = HWND(hwnd_raw as *mut _);
            let mut pt = POINT::default();
            if GetCursorPos(&mut pt).is_err() {
                return false;
            }
            if !ScreenToClient(hwnd, &mut pt).as_bool() {
                return false;
            }
            let mut height = f64::from(box_rect.height) * scale;
            if box_rect.height == SLIT_HITBOX.height && box_rect.width == SLIT_HITBOX.width {
                // Limit the slit to the first 14 physical pixels even at high DPI.
                height = height.min(f64::from(SLIT_HITBOX.height));
            }
            if pt.y < 0 || f64::from(pt.y) >= height {
                return false;
            }

            let mut client = RECT::default();
            if GetClientRect(hwnd, &mut client).is_err() {
                return false;
            }
            let width = f64::from(box_rect.width) * scale;
            let left = (f64::from(client.right) - width) / 2.0;
            let x = f64::from(pt.x);
            x >= left && x < left + width
        }
    }

    /// Detect fullscreen foreground app ONLY on the same monitor as our overlay,
    /// while ignoring Windows desktop (Progman / WorkerW) and taskbar (Shell_TrayWnd).
    pub fn is_same_monitor_fullscreen(self_hwnd_raw: isize) -> bool {
        unsafe {
            let self_hwnd = HWND(self_hwnd_raw as *mut _);
            let fg = GetForegroundWindow();
            if fg.0.is_null() || fg.0 as isize == self_hwnd_raw {
                return false;
            }

            let mut class_buf = [0u16; 128];
            let len = GetClassNameW(fg, &mut class_buf);
            if len > 0 {
                let cls = String::from_utf16_lossy(&class_buf[..len as usize]);
                if cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" {
                    return false;
                }
            }

            let self_mon = MonitorFromWindow(self_hwnd, MONITOR_DEFAULTTONEAREST);
            let fg_mon = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
            if self_mon != fg_mon {
                return false;
            }

            let mut fg_rect = RECT::default();
            if GetWindowRect(fg, &mut fg_rect).is_err() {
                return false;
            }
            let mut info = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            if !GetMonitorInfoW(fg_mon, &mut info).as_bool() {
                return false;
            }
            fg_rect.left <= info.rcMonitor.left
                && fg_rect.top <= info.rcMonitor.top
                && fg_rect.right >= info.rcMonitor.right
                && fg_rect.bottom >= info.rcMonitor.bottom
        }
    }
}

#[derive(Default)]
pub struct DisplayPrefs(pub Mutex<String>);

#[tauri::command]
pub fn monitors(window: WebviewWindow) -> Vec<String> {
    window
        .available_monitors()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|m| m.name().cloned())
        .collect()
}

#[tauri::command]
pub fn select_monitor(window: WebviewWindow, state: tauri::State<'_, DisplayPrefs>, name: String) {
    *state.0.lock().unwrap() = name;
    position_top_center(&window);
}

fn position_top_center(win: &WebviewWindow) {
    let name = win.state::<DisplayPrefs>().0.lock().unwrap().clone();
    let chosen = win
        .available_monitors()
        .unwrap_or_default()
        .into_iter()
        .find(|m| m.name() == Some(&name));
    if let (Some(monitor), Ok(size)) = (
        chosen.or_else(|| win.primary_monitor().ok().flatten()),
        win.outer_size(),
    ) {
        let x = monitor.position().x + (monitor.size().width as i32 - size.width as i32) / 2;
        let _ = win.set_position(tauri::PhysicalPosition {
            x,
            y: monitor.position().y,
        });
    }
}

#[cfg(windows)]
fn session_locked() -> bool {
    use windows::Win32::System::RemoteDesktop::*;
    let mut buffer = windows::core::PWSTR::null();
    let mut size = 0;
    unsafe {
        if WTSQuerySessionInformationW(
            WTS_CURRENT_SERVER_HANDLE,
            WTS_CURRENT_SESSION,
            WTSSessionInfoEx,
            &mut buffer,
            &mut size,
        )
        .is_err()
            || buffer.is_null()
        {
            return false;
        }
        let locked = if size as usize >= std::mem::size_of::<WTSINFOEXW>() {
            let info = &*buffer.0.cast::<WTSINFOEXW>();
            info.Level == 1
                && info.Data.WTSInfoExLevel1.SessionFlags == WTS_SESSIONSTATE_LOCK as i32
        } else {
            false
        };
        WTSFreeMemory(buffer.0.cast());
        locked
    }
}

#[tauri::command]
pub fn startup(enabled: Option<bool>) -> Result<bool, String> {
    #[cfg(windows)]
    {
        use winreg::{enums::*, RegKey};
        let path = r"Software\Microsoft\Windows\CurrentVersion\Run";
        let key = RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey_with_flags(
                path,
                if enabled.is_some() {
                    KEY_QUERY_VALUE | KEY_SET_VALUE
                } else {
                    KEY_QUERY_VALUE
                },
            )
            .map_err(|e| e.to_string())?;
        let label = "FluidCloudTodo";
        if let Some(on) = enabled {
            if on {
                let exe = std::env::current_exe().map_err(|e| e.to_string())?;
                key.set_value(label, &format!("\"{}\"", exe.display()))
                    .map_err(|e| e.to_string())?;
            } else if let Err(e) = key.delete_value(label) {
                if e.kind() != std::io::ErrorKind::NotFound {
                    return Err(e.to_string());
                }
            }
        }
        Ok(key.get_value::<String, _>(label).is_ok())
    }
    #[cfg(not(windows))]
    {
        let _ = enabled;
        Ok(false)
    }
}

pub fn init_overlay(app: AppHandle, window: WebviewWindow, hitbox: Arc<Mutex<Hitbox>>) {
    #[cfg(windows)]
    {
        if let Ok(hwnd) = window.hwnd() {
            let hwnd_raw = hwnd.0 as isize;
            win_impl::apply_base_styles(hwnd_raw);

            position_top_center(&window);

            thread::spawn(move || {
                let mut last_transparent = true;
                let mut locked = false;
                let mut last_fullscreen = false;
                let mut tick_count: u32 = 0;

                loop {
                    thread::sleep(Duration::from_millis(16));
                    tick_count = tick_count.wrapping_add(1);

                    let Some(win) = app.get_webview_window("main") else {
                        break;
                    };

                    // Re-center periodically (~every 3s) in case monitor or DPI changed
                    if tick_count % 192 == 0 {
                        position_top_center(&win);
                    }

                    if tick_count % 60 == 0 {
                        let current = session_locked();
                        if current && !locked {
                            let _ = app.emit("session-locked", ());
                        }
                        locked = current;
                    }
                    let fs = win_impl::is_same_monitor_fullscreen(hwnd_raw);
                    if fs != last_fullscreen {
                        let _ = app.emit("fullscreen-changed", fs);
                        last_fullscreen = fs;
                    }

                    // Hidden views explicitly send a zero hitbox.
                    let want_transparent = {
                        let scale = win.scale_factor().unwrap_or(1.0);
                        let current_box = *hitbox.lock().unwrap();
                        !win_impl::is_cursor_inside_hitbox(hwnd_raw, current_box, scale)
                    };

                    if want_transparent != last_transparent {
                        win_impl::set_click_through(hwnd_raw, want_transparent);
                        last_transparent = want_transparent;
                    }
                }
            });
        }
    }
}

#[tauri::command]
pub fn is_fullscreen_hidden(window: WebviewWindow) -> bool {
    #[cfg(windows)]
    {
        window
            .hwnd()
            .is_ok_and(|hwnd| win_impl::is_same_monitor_fullscreen(hwnd.0 as isize))
    }
    #[cfg(not(windows))]
    {
        let _ = window;
        false
    }
}

#[tauri::command]
pub fn set_input_focusable(window: WebviewWindow, focusable: bool) {
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        win_impl::set_focusable(hwnd.0 as isize, focusable);
    }
    if focusable {
        let _ = window.set_focus();
    }
}

#[tauri::command]
pub fn set_capture_excluded(window: WebviewWindow, excluded: bool) {
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        win_impl::set_capture_excluded(hwnd.0 as isize, excluded);
    }
    let _ = (window, excluded);
}
