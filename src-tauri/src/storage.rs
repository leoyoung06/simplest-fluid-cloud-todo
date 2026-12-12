use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

const PRIMARY: &str = "store.json";
const STAGED: &str = "store.json.tmp";
const BACKUP: &str = "store.json.bak";
const LEGACY: &str = "store.json.legacy";
const MAX_SAFE_INTEGER: u64 = (1 << 53) - 1;

#[derive(Default)]
pub struct StoreLock(Mutex<()>);

// Deserialize the complete schema before a file is eligible for recovery.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
struct StoreSchema {
    #[serde(default)]
    updated_at: u64,
    skin: Skin,
    auto_cycle: bool,
    sound_enabled: bool,
    #[serde(default)]
    show_completed: bool,
    last_logical_date: String,
    next_id: u64,
    todos: Vec<TodoSchema>,
    #[serde(default)]
    schedules: Vec<ScheduleSchema>,
    focus_logs: Vec<FocusLogSchema>,
    #[serde(default)]
    history: Vec<Completion>,
    settings: Option<Preferences>,
}

#[derive(Deserialize)]
#[serde(rename_all = "kebab-case")]
enum Skin {
    DarkFluid,
    Win11Glass,
    LightCloud,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
struct Completion {
    id: u64,
    title: String,
    cat: Category,
    date: String,
}

#[derive(Deserialize)]
struct Label {
    id: String,
    name: String,
    color: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
struct Preferences {
    focus: u32,
    rest: u32,
    long_rest: u32,
    long_every: u32,
    rollover: u32,
    delay: u32,
    weekly_goal: u32,
    volume: u32,
    opacity: u32,
    categories: Vec<Label>,
    accent: String,
    monitor: String,
    pause_on_lock: bool,
    preview: bool,
    motion: bool,
    auto_add: bool,
    follow_system: bool,
    avoid_fullscreen: bool,
    mute_fullscreen: bool,
    popout: bool,
    smart_dates: bool,
}

fn valid_color(color: &str) -> bool {
    color.len() == 7 && color.starts_with('#') && color[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

impl Preferences {
    fn valid(&self) -> bool {
        (1..=180).contains(&self.focus)
            && (1..=60).contains(&self.rest)
            && (1..=90).contains(&self.long_rest)
            && self.long_every <= 12
            && self.rollover <= 12
            && (100..=3000).contains(&self.delay)
            && (1..=10080).contains(&self.weekly_goal)
            && self.volume <= 100
            && (65..=100).contains(&self.opacity)
            && valid_color(&self.accent)
            && self.categories.len() == 4
            && self
                .categories
                .iter()
                .zip(["core", "habit", "urgent", "misc"])
                .all(|(a, id)| {
                    a.id == id
                        && (1..=4).contains(&a.name.encode_utf16().count())
                        && valid_color(&a.color)
                })
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
struct TodoSchema {
    pinned: Option<bool>,
    weekdays: Option<Vec<u8>>,
    inbox: Option<bool>,
    schedule_id: Option<u64>,
    id: u64,
    title: String,
    completed: bool,
    cat: Category,
    focused: bool,
    repeat: RepeatRule,
    carried_over: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Category {
    Core,
    Habit,
    Urgent,
    Misc,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
struct ScheduleSchema {
    time: Option<String>,
    reminder: Option<u64>,
    snooze: Option<u64>,
    reminded: Option<bool>,
    done: Option<bool>,
    auto: Option<bool>,
    repeat: Option<RepeatRule>,
    weekdays: Option<Vec<u8>>,
    pinned: Option<bool>,
    id: u64,
    title: String,
    date: String,
    #[serde(rename = "cat")]
    _cat: Category,
    created_at: u64,
}

#[derive(Deserialize)]
enum RepeatRule {
    #[serde(rename = "单次")]
    Once,
    #[serde(rename = "每天")]
    Daily,
    #[serde(rename = "工作日")]
    Weekdays,
    #[serde(rename = "每周")]
    Weekly,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FocusLogSchema {
    free: Option<u64>,
    date: String,
    minutes: u64,
    sessions: u64,
    by_category: CategoryMinutes,
}

#[derive(Deserialize)]
struct CategoryMinutes {
    core: u64,
    habit: u64,
    urgent: u64,
    misc: u64,
}

fn valid_time(t: &str) -> bool {
    let b = t.as_bytes();
    b.len() == 5
        && b[2] == b':'
        && [0, 1, 3, 4].iter().all(|i| b[*i].is_ascii_digit())
        && &t[..2] < "24"
        && &t[3..] < "60"
}
fn is_date(date: &str) -> bool {
    if date.len() != 10
        || !date.bytes().enumerate().all(|(index, byte)| match index {
            4 | 7 => byte == b'-',
            _ => byte.is_ascii_digit(),
        })
    {
        return false;
    }
    let year = date[..4].parse::<u32>().unwrap();
    let month = date[5..7].parse::<u32>().unwrap();
    let day = date[8..].parse::<u32>().unwrap();
    let month_length = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) => 29,
        2 => 28,
        _ => 0,
    };
    (1..=month_length).contains(&day)
}

impl StoreSchema {
    fn is_valid(&self) -> bool {
        let mut item_ids = HashSet::new();
        let mut log_dates = HashSet::new();
        self.updated_at <= MAX_SAFE_INTEGER
            && (1..=MAX_SAFE_INTEGER).contains(&self.next_id)
            && self.settings.as_ref().is_none_or(Preferences::valid)
            && self
                .history
                .iter()
                .all(|h| is_date(&h.date) && h.id <= MAX_SAFE_INTEGER)
            && is_date(&self.last_logical_date)
            && self.todos.iter().all(|todo| {
                (1..self.next_id).contains(&todo.id)
                    && item_ids.insert(todo.id)
                    && todo.weekdays.iter().flatten().all(|n| *n < 7)
                    && todo.schedule_id.unwrap_or_default() <= MAX_SAFE_INTEGER
            })
            && self.schedules.iter().all(|schedule| {
                (1..self.next_id).contains(&schedule.id)
                    && item_ids.insert(schedule.id)
                    && !schedule.title.is_empty()
                    && schedule
                        .time
                        .as_ref()
                        .is_none_or(|t| t.is_empty() || valid_time(t))
                    && schedule.weekdays.iter().flatten().all(|n| *n < 7)
                    && schedule.reminder.unwrap_or_default() <= MAX_SAFE_INTEGER
                    && schedule.snooze.unwrap_or_default() <= MAX_SAFE_INTEGER
                    && is_date(&schedule.date)
                    && schedule.created_at <= MAX_SAFE_INTEGER
            })
            && self.focus_logs.iter().all(|log| {
                let minutes = &log.by_category;
                is_date(&log.date)
                    && log_dates.insert(log.date.as_str())
                    && [
                        log.free.unwrap_or_default(),
                        log.minutes,
                        log.sessions,
                        minutes.core,
                        minutes.habit,
                        minutes.urgent,
                        minutes.misc,
                    ]
                    .into_iter()
                    .all(|value| value <= MAX_SAFE_INTEGER)
            })
    }
}

struct Snapshot {
    payload: String,
    updated_at: u64,
}

impl Snapshot {
    fn parse(payload: String) -> Option<Self> {
        let data: StoreSchema = serde_json::from_str(&payload).ok()?;
        data.is_valid().then_some(Self {
            payload,
            updated_at: data.updated_at,
        })
    }
}

fn read_snapshot(dir: &Path, name: &str) -> io::Result<Option<Snapshot>> {
    match fs::read_to_string(dir.join(name)) {
        Ok(payload) => Ok(Snapshot::parse(payload)),
        Err(error)
            if matches!(
                error.kind(),
                io::ErrorKind::NotFound | io::ErrorKind::InvalidData
            ) =>
        {
            Ok(None)
        }
        Err(error) => Err(error),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedStore {
    payload: String,
    needs_repair: bool,
}

fn load_from_dir(dir: &Path) -> Option<LoadedStore> {
    // On equal timestamps a flushed, interrupted write takes precedence over the older primary.
    [BACKUP, PRIMARY, STAGED]
        .into_iter()
        .filter_map(|name| {
            read_snapshot(dir, name)
                .ok()
                .flatten()
                .map(|data| (name, data))
        })
        .max_by_key(|(_, data)| data.updated_at)
        .map(|(name, data)| LoadedStore {
            payload: data.payload,
            needs_repair: name != PRIMARY,
        })
}

fn write_replacement(dir: &Path, staged: &str, target: &str, payload: &str) -> io::Result<()> {
    let staged = dir.join(staged);
    {
        let mut file = File::create(&staged)?;
        file.write_all(payload.as_bytes())?;
        file.sync_all()?;
    }
    fs::rename(staged, dir.join(target))
}

fn save_to_dir(dir: &Path, payload: String) -> io::Result<()> {
    let incoming = Snapshot::parse(payload)
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "Invalid store data"))?;
    let backup = read_snapshot(dir, BACKUP)?;
    let primary = read_snapshot(dir, PRIMARY)?;
    let staged = read_snapshot(dir, STAGED)?;
    let latest = [backup.as_ref(), primary.as_ref(), staged.as_ref()]
        .into_iter()
        .flatten()
        .max_by_key(|data| data.updated_at);

    if let Some(latest) = latest {
        if latest.updated_at > incoming.updated_at {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "A newer store already exists",
            ));
        }

        let legacy = [primary.as_ref(), staged.as_ref(), backup.as_ref()]
            .into_iter()
            .flatten()
            .find(|data| data.updated_at == 0);
        if let Some(legacy) = legacy {
            if incoming.updated_at > 0 && !dir.join(LEGACY).try_exists()? {
                write_replacement(dir, "store.json.legacy.tmp", LEGACY, &legacy.payload)?;
            }
        }

        // Back up the last valid snapshot before reusing the staging file.
        if !backup
            .as_ref()
            .is_some_and(|data| data.payload == latest.payload)
        {
            write_replacement(dir, "store.json.bak.tmp", BACKUP, &latest.payload)?;
        }
    }

    write_replacement(dir, STAGED, PRIMARY, &incoming.payload)
}

fn with_store<T>(
    app: &AppHandle,
    operation: impl FnOnce(&Path) -> io::Result<T>,
) -> Result<T, String> {
    let lock = app.state::<StoreLock>();
    let _guard = lock.0.lock().map_err(|error| error.to_string())?;
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    operation(&dir).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn load_store(app: AppHandle) -> Result<Option<LoadedStore>, String> {
    tauri::async_runtime::spawn_blocking(move || with_store(&app, |dir| Ok(load_from_dir(dir))))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn save_store(app: AppHandle, payload: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || with_store(&app, |dir| save_to_dir(dir, payload)))
        .await
        .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn recovers_interrupted_writes_after_primary_corruption() {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "fluid-cloud-storage-{}-{nonce}",
            std::process::id()
        ));
        fs::create_dir(&dir).unwrap();

        let payload = |timestamp| {
            serde_json::json!({
                "updatedAt": timestamp,
                "skin": "win11-glass",
                "autoCycle": true,
                "soundEnabled": true,
                "lastLogicalDate": "2026-12-14",
                "nextId": 1,
                "todos": [],
                "focusLogs": []
            })
            .to_string()
        };
        fs::write(dir.join(PRIMARY), "{}").unwrap();
        fs::write(dir.join(BACKUP), payload(1)).unwrap();
        fs::write(dir.join(STAGED), "{\"updatedAt\":2").unwrap();
        let recovered = load_from_dir(&dir).unwrap();
        assert_eq!(recovered.payload, payload(1));
        assert!(recovered.needs_repair);

        save_to_dir(&dir, payload(2)).unwrap();
        assert_eq!(fs::read_to_string(dir.join(BACKUP)).unwrap(), payload(1));
        fs::write(dir.join(PRIMARY), "{}").unwrap();
        fs::write(dir.join(STAGED), payload(3)).unwrap();
        assert_eq!(load_from_dir(&dir).unwrap().payload, payload(3));

        save_to_dir(&dir, payload(4)).unwrap();
        assert_eq!(fs::read_to_string(dir.join(BACKUP)).unwrap(), payload(3));
        let recovered = load_from_dir(&dir).unwrap();
        assert_eq!(recovered.payload, payload(4));
        assert!(!recovered.needs_repair);

        let mut with_schedule: serde_json::Value = serde_json::from_str(&payload(5)).unwrap();
        with_schedule["nextId"] = serde_json::json!(2);
        with_schedule["schedules"] = serde_json::json!([{
            "id": 1,
            "title": "汇报",
            "date": "2028-02-29",
            "cat": "core",
            "createdAt": 1835395200000_u64
        }]);
        let scheduled_payload = with_schedule.to_string();
        save_to_dir(&dir, scheduled_payload.clone()).unwrap();

        with_schedule["updatedAt"] = serde_json::json!(6);
        with_schedule["schedules"][0]["date"] = serde_json::json!("2027-02-29");
        fs::write(dir.join(STAGED), with_schedule.to_string()).unwrap();
        assert_eq!(load_from_dir(&dir).unwrap().payload, scheduled_payload);
        fs::remove_dir_all(dir).unwrap();
    }
}

#[tauri::command]
pub fn export_backup(app: AppHandle, payload: String) -> Result<String, String> {
    let data = Snapshot::parse(payload).ok_or("invalid backup")?;
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();
    let path = dir.join(format!("流体云-{stamp}.json"));
    let mut file = File::options()
        .create_new(true)
        .write(true)
        .open(&path)
        .map_err(|e| e.to_string())?;
    file.write_all(data.payload.as_bytes())
        .and_then(|_| file.sync_all())
        .map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}
#[cfg(test)]
#[test]
fn validates_current_and_corrupt_cloud_data() {
    let raw = include_str!("../../tests/v06.json");
    let mut data: serde_json::Value = serde_json::from_str(raw).unwrap();
    assert!(Snapshot::parse(raw.into()).is_some());
    data["settings"]["focus"] = serde_json::json!(0);
    assert!(Snapshot::parse(data.to_string()).is_none());
    data["settings"]["focus"] = serde_json::json!(25);
    data["schedules"][0]["time"] = serde_json::json!("24:11");
    assert!(Snapshot::parse(data.to_string()).is_none());
}
