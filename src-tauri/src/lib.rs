use sqlx::{sqlite::SqliteConnectOptions, Connection, Row, SqliteConnection};
use tauri::Manager;
use tauri_plugin_sql::{Migration, MigrationKind};

const MEMO_MIGRATION: &str = include_str!("../migrations/0001_memos.sql");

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
        if columns.len() != expected.len() {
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
    }
    connection.close().await?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let path = app.path().app_config_dir()?.join("market-font-lab.sqlite");
            let status = tauri::async_runtime::block_on(validate_database(&path))
                .map_err(|error| error.to_string());
            app.manage(DatabaseStatus(status));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![database_status])
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations(
                    "sqlite:market-font-lab.sqlite",
                    vec![Migration {
                        version: 1,
                        description: "create_memos",
                        sql: MEMO_MIGRATION,
                        kind: MigrationKind::Up,
                    }],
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
