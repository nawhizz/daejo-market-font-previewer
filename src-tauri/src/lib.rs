use serde::Serialize;
use sqlx::{sqlite::SqliteConnectOptions, Connection, Row, SqliteConnection};
use std::sync::Mutex;
use tauri::{Emitter, Manager};
#[cfg(desktop)]
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_sql::{Migration, MigrationKind};
mod branding;

const MEMO_MIGRATION: &str = include_str!("../migrations/0001_memos.sql");
const SETTINGS_MIGRATION: &str = include_str!("../migrations/0002_app_settings.sql");

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct ShortcutStatus {
    registered: bool,
    fallback_registered: bool,
    error: Option<String>,
}

#[derive(Default)]
struct SettingsShortcut(Mutex<ShortcutStatus>);

#[tauri::command]
fn settings_shortcut_status(
    state: tauri::State<'_, SettingsShortcut>,
) -> Result<ShortcutStatus, String> {
    state
        .0
        .lock()
        .map(|status| status.clone())
        .map_err(|error| error.to_string())
}

#[cfg(desktop)]
fn settings_shortcut() -> Shortcut {
    Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyM)
}

#[cfg(desktop)]
fn fallback_shortcut() -> Shortcut {
    Shortcut::new(None, Code::F2)
}

#[cfg(desktop)]
fn update_shortcut_registration(app: &tauri::AppHandle, focused: bool) {
    let state = app.state::<SettingsShortcut>();
    let mut status = match state.0.lock() {
        Ok(status) => status.clone(),
        Err(_) => return,
    };
    let mut errors = Vec::new();
    for (shortcut, label, registered) in [
        (settings_shortcut(), "Ctrl+Alt+M", &mut status.registered),
        (fallback_shortcut(), "F2", &mut status.fallback_registered),
    ] {
        if focused && !*registered {
            match app.global_shortcut().register(shortcut) {
                Ok(()) => *registered = true,
                Err(error) => {
                    eprintln!("Could not register {label}: {error}");
                    errors.push(if error.to_string().contains("already registered") {
                        format!("{label}은 다른 프로그램이 사용 중입니다.")
                    } else {
                        format!("{label} 단축키를 등록하지 못했습니다.")
                    });
                }
            }
        } else if !focused && *registered {
            match app.global_shortcut().unregister(shortcut) {
                Ok(()) => *registered = false,
                Err(error) => {
                    eprintln!("Could not unregister {label}: {error}");
                    errors.push(format!("{label} 단축키를 해제하지 못했습니다."));
                }
            }
        }
    }
    if focused {
        status.error = if errors.is_empty() {
            None
        } else {
            let fallback = if status.fallback_registered {
                " F2 또는 처음 화면의 앱 설정 버튼을 사용해주세요."
            } else {
                " 처음 화면의 앱 설정 버튼을 사용해주세요."
            };
            Some(format!("{}{fallback}", errors.join(" ")))
        };
    } else if !errors.is_empty() {
        status.error = Some(errors.join(" "));
    }
    if let Ok(mut current) = state.0.lock() {
        *current = status.clone();
    }
    let _ = app.emit_to("main", "font-settings-shortcut-status", status);
}

struct DatabaseStatus(Result<(), String>);

#[tauri::command]
fn database_status(status: tauri::State<'_, DatabaseStatus>) -> Result<(), String> {
    status.0.clone()
}

// Validate before plugin migrations, so incompatible files are never rewritten.
async fn validate_database(path: &std::path::Path) -> Result<(), Box<dyn std::error::Error>> {
    if !path.exists() {
        return Ok(());
    }
    let options = SqliteConnectOptions::new().filename(path).read_only(true);
    let mut connection = SqliteConnection::connect_with(&options).await?;
    let check: (String,) = sqlx::query_as("PRAGMA quick_check")
        .fetch_one(&mut connection)
        .await?;
    if check.0 != "ok" {
        return Err("SQLite integrity check failed".into());
    }
    let columns = sqlx::query("PRAGMA table_info(memos)")
        .fetch_all(&mut connection)
        .await?;
    if !columns.is_empty() {
        let expected = [
            ("id", true, true),
            ("content", true, false),
            ("styles", true, false),
            ("bg_color", true, false),
            ("author_name", false, false),
            ("created_at", true, false),
        ];
        if columns.len() != expected.len() && columns.len() != expected.len() + 1 {
            return Err("Incompatible memos schema".into());
        }
        for (row, (name, required, primary)) in columns.iter().zip(expected) {
            if row.get::<String, _>("name") != name
                || !row.get::<String, _>("type").eq_ignore_ascii_case("TEXT")
                || (row.get::<i64, _>("notnull") != 0) != required
                || (row.get::<i64, _>("pk") != 0) != primary
            {
                return Err("Incompatible memos schema".into());
            }
        }
        if let Some(column) = columns.get(6) {
            if column.get::<String, _>("name") != "font_id"
                || column.get::<String, _>("type") != "TEXT"
                || column.get::<i64, _>("notnull") != 1
                || column.get::<i64, _>("pk") != 0
            {
                return Err("Incompatible memos font schema".into());
            }
        }
    }
    connection.close().await?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().manage(SettingsShortcut::default());
    #[cfg(desktop)]
    let builder = builder.plugin(
        tauri_plugin_global_shortcut::Builder::new()
            .with_handler(|app, shortcut, event| {
                if (shortcut == &settings_shortcut() || shortcut == &fallback_shortcut())
                    && event.state() == ShortcutState::Pressed
                {
                    if let Some(window) = app.get_webview_window("main") {
                        if window.is_focused().unwrap_or(false) {
                            let _ = app.emit_to("main", "font-settings-toggle", ());
                        }
                    }
                }
            })
            .build(),
    );
    builder
        .setup(|app| {
            let path = app.path().app_config_dir()?.join("market-font-lab.sqlite");
            let status = tauri::async_runtime::block_on(validate_database(&path))
                .map_err(|error| error.to_string());
            app.manage(DatabaseStatus(status));
            #[cfg(desktop)]
            if let Some(window) = app.get_webview_window("main") {
                update_shortcut_registration(app.handle(), window.is_focused().unwrap_or(false));
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            #[cfg(desktop)]
            if window.label() == "main" {
                match event {
                    tauri::WindowEvent::Focused(focused) => {
                        update_shortcut_registration(window.app_handle(), *focused)
                    }
                    tauri::WindowEvent::Destroyed => {
                        update_shortcut_registration(window.app_handle(), false)
                    }
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            database_status,
            settings_shortcut_status,
            branding::save_branding,
            branding::reset_app_data,
            branding::initialize_memo_fonts
        ])
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations(
                    "sqlite:market-font-lab.sqlite",
                    vec![
                        Migration {
                            version: 1,
                            description: "create_memos",
                            sql: MEMO_MIGRATION,
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 2,
                            description: "create_app_settings",
                            sql: SETTINGS_MIGRATION,
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 3,
                            description: "add_branding_and_memo_fonts",
                            sql: branding::MIGRATION,
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 4,
                            description: "add_experience_button_images",
                            sql: branding::BUTTON_MIGRATION,
                            kind: MigrationKind::Up,
                        },
                    ],
                )
                .build(),
        )
        .run(tauri::generate_context!())
        .expect(
            "Market Font Lab could not start. Check the SQLite file and application permissions.",
        );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migration_and_schema_validation_preserve_data() {
        tauri::async_runtime::block_on(async {
            let directory = tempfile::tempdir().unwrap();
            let path = directory.path().join("test.sqlite");
            validate_database(&path).await.unwrap();
            let options = SqliteConnectOptions::new()
                .filename(&path)
                .create_if_missing(true);
            let mut connection = SqliteConnection::connect_with(&options).await.unwrap();
            sqlx::raw_sql(MEMO_MIGRATION)
                .execute(&mut connection)
                .await
                .unwrap();
            sqlx::query("INSERT INTO memos VALUES (?, ?, ?, ?, ?, ?)")
                .bind("memo-1")
                .bind("시장\n안녕하세요")
                .bind("{}")
                .bind("#FFFFFF")
                .bind(Option::<String>::None)
                .bind("2026-10-04T00:00:00.000Z")
                .execute(&mut connection)
                .await
                .unwrap();
            sqlx::raw_sql(MEMO_MIGRATION)
                .execute(&mut connection)
                .await
                .unwrap();
            connection.close().await.unwrap();
            validate_database(&path).await.unwrap();
            let mut connection = SqliteConnection::connect_with(&options).await.unwrap();
            let (content,): (String,) = sqlx::query_as("SELECT content FROM memos")
                .fetch_one(&mut connection)
                .await
                .unwrap();
            assert_eq!(content, "시장\n안녕하세요");
            connection.close().await.unwrap();
        });
    }

    #[test]
    fn settings_migration_preserves_memos_and_saved_settings() {
        tauri::async_runtime::block_on(async {
            let directory = tempfile::tempdir().unwrap();
            let path = directory.path().join("settings.sqlite");
            let options = SqliteConnectOptions::new()
                .filename(&path)
                .create_if_missing(true);
            let mut connection = SqliteConnection::connect_with(&options).await.unwrap();
            sqlx::raw_sql(MEMO_MIGRATION)
                .execute(&mut connection)
                .await
                .unwrap();
            sqlx::query("INSERT INTO memos VALUES ('old', '기존 메모', '{}', '#FFFFFF', NULL, '2026-10-04')").execute(&mut connection).await.unwrap();
            sqlx::raw_sql(SETTINGS_MIGRATION)
                .execute(&mut connection)
                .await
                .unwrap();
            let defaults: (String, String) =
                sqlx::query_as("SELECT styles, bg_color FROM app_settings WHERE id = 1")
                    .fetch_one(&mut connection)
                    .await
                    .unwrap();
            assert!(defaults.0.contains("56px"));
            assert_eq!(defaults.1, "#FFFFFF");
            sqlx::query("UPDATE app_settings SET styles = 'custom', bg_color = '#E0F2F1'")
                .execute(&mut connection)
                .await
                .unwrap();
            sqlx::raw_sql(SETTINGS_MIGRATION)
                .execute(&mut connection)
                .await
                .unwrap();
            let saved: (String, String) =
                sqlx::query_as("SELECT styles, bg_color FROM app_settings WHERE id = 1")
                    .fetch_one(&mut connection)
                    .await
                    .unwrap();
            assert_eq!(saved, ("custom".into(), "#E0F2F1".into()));
            let memo: (String,) = sqlx::query_as("SELECT content FROM memos WHERE id = 'old'")
                .fetch_one(&mut connection)
                .await
                .unwrap();
            assert_eq!(memo.0, "기존 메모");
            drop(connection);
            validate_database(&path).await.unwrap();
        });
    }

    #[test]
    fn incompatible_schema_is_rejected() {
        tauri::async_runtime::block_on(async {
            let directory = tempfile::tempdir().unwrap();
            let path = directory.path().join("invalid.sqlite");
            let options = SqliteConnectOptions::new()
                .filename(&path)
                .create_if_missing(true);
            let mut connection = SqliteConnection::connect_with(&options).await.unwrap();
            sqlx::query("CREATE TABLE memos (id INTEGER)")
                .execute(&mut connection)
                .await
                .unwrap();
            connection.close().await.unwrap();
            assert!(validate_database(&path).await.is_err());
        });
    }
}
