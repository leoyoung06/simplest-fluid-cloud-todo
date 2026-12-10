use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn store_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("store.json"))
}

#[tauri::command]
pub fn load_store(app: AppHandle) -> Result<Option<String>, String> {
    let path = store_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(path).map_err(|e| e.to_string())?;
    Ok(Some(content))
}

#[tauri::command]
pub fn save_store(app: AppHandle, payload: String) -> Result<(), String> {
    let path = store_path(&app)?;
    fs::write(path, payload).map_err(|e| e.to_string())
}
