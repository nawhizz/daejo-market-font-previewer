use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use sqlx::{sqlite::SqliteConnectOptions, Connection, SqliteConnection};
use std::{path::Path, time::Duration};
use tauri::Manager;

pub const MIGRATION: &str = include_str!("../migrations/0003_branding.sql");
pub const BUTTON_MIGRATION: &str = include_str!("../migrations/0004_experience_buttons.sql");
const DEFAULT_BRAND: &str = r#"{"title":"대조시장 폰트 체험","fontName":"은평대조어울림체","fontId":"builtin:daejo","homeBackgroundId":"builtin:home-background","homeButtonId":"builtin:home-button","experienceBannerId":"builtin:experience-banner","experienceBackButtonId":"builtin:experience-back-button","experienceMemoButtonId":"builtin:experience-memo-button","experienceSaveButtonId":"builtin:experience-save-button","placeholder":"은평대조어울림체를 타이핑해보세요. . .","previewText":"은평대조어울림체\n우리 시장, 우리 이야기"}"#;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BrandSettings {
    title: String,
    font_name: String,
    font_id: String,
    home_background_id: String,
    home_button_id: String,
    experience_banner_id: String,
    experience_back_button_id: String,
    experience_memo_button_id: String,
    experience_save_button_id: String,
    placeholder: String,
    preview_text: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Asset {
    id: String,
    kind: String,
    name: String,
    mime: String,
    data: String,
}

async fn connect(path: &Path) -> Result<SqliteConnection, String> {
    SqliteConnection::connect_with(
        &SqliteConnectOptions::new()
            .filename(path)
            .busy_timeout(Duration::from_secs(5)),
    )
    .await
    .map_err(|error| error.to_string())
}

async fn ensure_font_column(path: &Path) -> Result<(), String> {
    super::validate_database(path)
        .await
        .map_err(|e| e.to_string())?;
    let mut connection = connect(path).await?;
    let mut transaction = connection
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(|e| e.to_string())?;
    let count: (i64,) =
        sqlx::query_as("SELECT count(*) FROM pragma_table_info('memos') WHERE name = 'font_id'")
            .fetch_one(&mut *transaction)
            .await
            .map_err(|e| e.to_string())?;
    if count.0 == 0 {
        sqlx::query("ALTER TABLE memos ADD COLUMN font_id TEXT NOT NULL DEFAULT 'builtin:daejo'")
            .execute(&mut *transaction)
            .await
            .map_err(|e| e.to_string())?;
    }
    transaction.commit().await.map_err(|e| e.to_string())?;
    if let Err(error) = connection.close().await {
        eprintln!("Could not close initialized database: {error}");
    }
    Ok(())
}

#[tauri::command]
pub async fn initialize_memo_fonts(app: tauri::AppHandle) -> Result<(), String> {
    ensure_font_column(
        &app.path()
            .app_config_dir()
            .map_err(|e| e.to_string())?
            .join("market-font-lab.sqlite"),
    )
    .await
}

fn validate_asset(asset: &Asset) -> Result<(), String> {
    if asset.id.len() != 36
        || !asset.id.bytes().enumerate().all(|(i, c)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                c == b'-'
            } else {
                c.is_ascii_hexdigit()
            }
        })
        || asset.name.is_empty()
        || asset.name.chars().count() > 255
    {
        return Err("Invalid asset identifier or name".into());
    }
    let limit = match asset.kind.as_str() {
        "font" => 20 * 1024 * 1024,
        "image" => 10 * 1024 * 1024,
        _ => return Err("Invalid asset kind".into()),
    };
    if asset.data.len() > ((limit + 2) / 3) * 4 {
        return Err("Asset exceeds file size limit".into());
    }
    let bytes = STANDARD
        .decode(&asset.data)
        .map_err(|_| "Invalid base64 asset")?;
    if bytes.is_empty() || bytes.len() > limit {
        return Err("Asset exceeds file size limit".into());
    }
    let valid = match (asset.kind.as_str(), asset.mime.as_str()) {
        ("font", "font/ttf") => bytes.starts_with(&[0, 1, 0, 0]) || bytes.starts_with(b"true"),
        ("font", "font/otf") => bytes.starts_with(b"OTTO"),
        ("font", "font/woff") => bytes.starts_with(b"wOFF"),
        ("font", "font/woff2") => bytes.starts_with(b"wOF2"),
        ("image", "image/png") => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        ("image", "image/jpeg") => bytes.starts_with(b"\xff\xd8\xff"),
        ("image", "image/webp") => bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP"),
        ("image", "image/svg+xml") => std::str::from_utf8(&bytes).is_ok_and(|text| {
            text.trim_start().starts_with("<svg")
                && !text.contains("<script")
                && !text.contains("<foreignObject")
        }),
        _ => false,
    };
    if !valid {
        return Err("Asset format does not match its type".into());
    }
    Ok(())
}

async fn save(path: &Path, settings: BrandSettings, assets: Vec<Asset>) -> Result<(), String> {
    for text in [&settings.title, &settings.font_name] {
        if text.trim().is_empty() || text.chars().count() > 100 {
            return Err("Invalid brand name".into());
        }
    }
    if settings.placeholder.chars().count() > 200
        || settings.preview_text.is_empty()
        || settings.preview_text.chars().count() > 500
        || assets.len() > 7
    {
        return Err("Invalid brand content".into());
    }
    for asset in &assets {
        validate_asset(asset)?;
    }
    let mut connection = connect(path).await?;
    let mut transaction = connection.begin().await.map_err(|e| e.to_string())?;
    for asset in &assets {
        sqlx::query("INSERT INTO assets (id, kind, name, mime, data) VALUES (?, ?, ?, ?, ?)")
            .bind(&asset.id)
            .bind(&asset.kind)
            .bind(&asset.name)
            .bind(&asset.mime)
            .bind(&asset.data)
            .execute(&mut *transaction)
            .await
            .map_err(|e| e.to_string())?;
    }
    for (id, builtin, kind) in [
        (&settings.font_id, "builtin:daejo", "font"),
        (
            &settings.home_background_id,
            "builtin:home-background",
            "image",
        ),
        (&settings.home_button_id, "builtin:home-button", "image"),
        (
            &settings.experience_banner_id,
            "builtin:experience-banner",
            "image",
        ),
        (
            &settings.experience_back_button_id,
            "builtin:experience-back-button",
            "image",
        ),
        (
            &settings.experience_memo_button_id,
            "builtin:experience-memo-button",
            "image",
        ),
        (
            &settings.experience_save_button_id,
            "builtin:experience-save-button",
            "image",
        ),
    ] {
        if id == builtin {
            continue;
        }
        let found: Option<(String,)> = sqlx::query_as("SELECT kind FROM assets WHERE id = ?")
            .bind(id)
            .fetch_optional(&mut *transaction)
            .await
            .map_err(|e| e.to_string())?;
        if found.as_ref().map(|row| row.0.as_str()) != Some(kind) {
            return Err("Invalid asset reference".into());
        }
    }
    sqlx::query("INSERT INTO brand_settings (id, settings) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET settings = excluded.settings")
        .bind(serde_json::to_string(&settings).map_err(|e| e.to_string())?)
        .execute(&mut *transaction)
        .await
        .map_err(|e| e.to_string())?;
    transaction.commit().await.map_err(|e| e.to_string())?;
    if let Err(error) = connection.close().await {
        eprintln!("Could not close committed branding connection: {error}");
    }
    Ok(())
}

async fn reset(path: &Path, scope: &str) -> Result<(), String> {
    if !["memos", "all"].contains(&scope) {
        return Err("Invalid reset scope".into());
    }
    let mut connection = connect(path).await?;
    let mut transaction = connection.begin().await.map_err(|e| e.to_string())?;
    sqlx::query("DELETE FROM memos")
        .execute(&mut *transaction)
        .await
        .map_err(|e| e.to_string())?;
    if scope == "all" {
        sqlx::query("DELETE FROM assets")
            .execute(&mut *transaction)
            .await
            .map_err(|e| e.to_string())?;
        sqlx::query("DELETE FROM brand_settings")
            .execute(&mut *transaction)
            .await
            .map_err(|e| e.to_string())?;
        sqlx::query("INSERT INTO brand_settings VALUES (1, ?)")
            .bind(DEFAULT_BRAND)
            .execute(&mut *transaction)
            .await
            .map_err(|e| e.to_string())?;
        sqlx::query("DELETE FROM app_settings")
            .execute(&mut *transaction)
            .await
            .map_err(|e| e.to_string())?;
        sqlx::query("INSERT INTO app_settings (id, styles, bg_color) VALUES (1, ?, '#FFFFFF')")
            .bind("{\"color\":\"#212121\",\"fontSize\":\"56px\",\"fontWeight\":\"normal\",\"fontStyle\":\"normal\",\"lineHeight\":1.5,\"letterSpacing\":\"0em\"}")
            .execute(&mut *transaction)
            .await
            .map_err(|e| e.to_string())?;
    }
    transaction.commit().await.map_err(|e| e.to_string())?;
    if let Err(error) = connection.close().await {
        eprintln!("Could not close committed reset connection: {error}");
    }
    Ok(())
}

#[tauri::command]
pub async fn save_branding(
    app: tauri::AppHandle,
    settings: BrandSettings,
    assets: Vec<Asset>,
) -> Result<(), String> {
    super::validate_database(
        &app.path()
            .app_config_dir()
            .map_err(|e| e.to_string())?
            .join("market-font-lab.sqlite"),
    )
    .await
    .map_err(|e| e.to_string())?;
    save(
        &app.path()
            .app_config_dir()
            .map_err(|e| e.to_string())?
            .join("market-font-lab.sqlite"),
        settings,
        assets,
    )
    .await
}
#[tauri::command]
pub async fn reset_app_data(app: tauri::AppHandle, scope: String) -> Result<(), String> {
    let path = app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join("market-font-lab.sqlite");
    super::validate_database(&path)
        .await
        .map_err(|e| e.to_string())?;
    reset(&path, &scope).await
}

#[cfg(test)]
mod tests {
    use super::*;
    async fn database() -> (tempfile::TempDir, std::path::PathBuf) {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("test.sqlite");
        let mut connection = SqliteConnection::connect_with(
            &SqliteConnectOptions::new()
                .filename(&path)
                .create_if_missing(true),
        )
        .await
        .unwrap();
        for sql in [
            super::super::MEMO_MIGRATION,
            super::super::SETTINGS_MIGRATION,
            MIGRATION,
            BUTTON_MIGRATION,
        ] {
            sqlx::raw_sql(sql).execute(&mut connection).await.unwrap();
        }
        connection.close().await.unwrap();
        ensure_font_column(&path).await.unwrap();
        (directory, path)
    }
    #[test]
    fn branding_and_resets_are_transactional() {
        tauri::async_runtime::block_on(async {
            let (_directory, path) = database().await;
            let mut connection = connect(&path).await.unwrap();
            sqlx::query("INSERT INTO memos (id,content,styles,bg_color,created_at) VALUES ('old','기존','{}','#FFFFFF','today')").execute(&mut connection).await.unwrap();
            let mut brand: BrandSettings = serde_json::from_str(DEFAULT_BRAND).unwrap();
            brand.title = "새 폰트".into();
            brand.font_id = "12345678-1234-1234-1234-123456789abc".into();
            let asset = Asset {
                id: brand.font_id.clone(),
                kind: "font".into(),
                name: "test.ttf".into(),
                mime: "font/ttf".into(),
                data: STANDARD.encode([0, 1, 0, 0, 1]),
            };
            save(&path, brand, vec![asset]).await.unwrap();
            let before: (String,) = sqlx::query_as("SELECT settings FROM brand_settings")
                .fetch_one(&mut connection)
                .await
                .unwrap();
            let mut invalid: BrandSettings = serde_json::from_str(DEFAULT_BRAND).unwrap();
            invalid.font_id = "missing".into();
            let orphan = Asset {
                id: "aaaaaaaa-1234-1234-1234-123456789abc".into(),
                kind: "font".into(),
                name: "orphan.ttf".into(),
                mime: "font/ttf".into(),
                data: STANDARD.encode([0, 1, 0, 0, 1]),
            };
            assert!(save(&path, invalid, vec![orphan]).await.is_err());
            assert_eq!(
                sqlx::query_as::<_, (i64,)>("SELECT count(*) FROM assets")
                    .fetch_one(&mut connection)
                    .await
                    .unwrap()
                    .0,
                1
            );
            let after: (String,) = sqlx::query_as("SELECT settings FROM brand_settings")
                .fetch_one(&mut connection)
                .await
                .unwrap();
            assert_eq!(before, after);
            reset(&path, "memos").await.unwrap();
            assert_eq!(
                sqlx::query_as::<_, (i64,)>("SELECT count(*) FROM memos")
                    .fetch_one(&mut connection)
                    .await
                    .unwrap()
                    .0,
                0
            );
            assert_eq!(
                sqlx::query_as::<_, (String,)>("SELECT settings FROM brand_settings")
                    .fetch_one(&mut connection)
                    .await
                    .unwrap()
                    .0,
                before.0
            );
            let count: (i64,) = sqlx::query_as("SELECT count(*) FROM assets")
                .fetch_one(&mut connection)
                .await
                .unwrap();
            assert_eq!(count.0, 1);
            assert!(reset(&path, "invalid").await.is_err());
            reset(&path, "all").await.unwrap();
            let defaults: (String,) = sqlx::query_as("SELECT settings FROM brand_settings")
                .fetch_one(&mut connection)
                .await
                .unwrap();
            assert_eq!(defaults.0, DEFAULT_BRAND);
            assert_eq!(
                sqlx::query_as::<_, (i64,)>("SELECT count(*) FROM assets")
                    .fetch_one(&mut connection)
                    .await
                    .unwrap()
                    .0,
                0
            );
            let settings: (String,) = sqlx::query_as("SELECT bg_color FROM app_settings")
                .fetch_one(&mut connection)
                .await
                .unwrap();
            assert_eq!(settings.0, "#FFFFFF");
            reset(&path, "all").await.unwrap();
            super::super::validate_database(&path).await.unwrap();
        });
    }
    #[test]
    fn reset_failure_rolls_back_deleted_memos() {
        tauri::async_runtime::block_on(async {
            let (_directory, path) = database().await;
            let mut connection = connect(&path).await.unwrap();
            sqlx::query("INSERT INTO memos (id,content,styles,bg_color,created_at) VALUES ('old','기존','{}','#FFFFFF','today')").execute(&mut connection).await.unwrap();
            sqlx::query("CREATE TRIGGER block_reset BEFORE DELETE ON app_settings BEGIN SELECT RAISE(ABORT, 'blocked'); END").execute(&mut connection).await.unwrap();
            assert!(reset(&path, "all").await.is_err());
            assert_eq!(
                sqlx::query_as::<_, (i64,)>("SELECT count(*) FROM memos")
                    .fetch_one(&mut connection)
                    .await
                    .unwrap()
                    .0,
                1
            );
        });
    }

    #[test]
    fn font_column_initialization_preserves_existing_node_databases() {
        tauri::async_runtime::block_on(async {
            let directory = tempfile::tempdir().unwrap();
            let path = directory.path().join("node.sqlite");
            let mut connection = SqliteConnection::connect_with(
                &SqliteConnectOptions::new()
                    .filename(&path)
                    .create_if_missing(true),
            )
            .await
            .unwrap();
            sqlx::raw_sql(super::super::MEMO_MIGRATION)
                .execute(&mut connection)
                .await
                .unwrap();
            sqlx::query(
                "ALTER TABLE memos ADD COLUMN font_id TEXT NOT NULL DEFAULT 'builtin:daejo'",
            )
            .execute(&mut connection)
            .await
            .unwrap();
            sqlx::query("INSERT INTO memos (id, content, styles, bg_color, created_at) VALUES ('node', '보존', '{}', '#FFFFFF', 'today')").execute(&mut connection).await.unwrap();
            sqlx::raw_sql(MIGRATION)
                .execute(&mut connection)
                .await
                .unwrap();
            ensure_font_column(&path).await.unwrap();
            ensure_font_column(&path).await.unwrap();
            let saved: (String, String) =
                sqlx::query_as("SELECT content, font_id FROM memos WHERE id = 'node'")
                    .fetch_one(&mut connection)
                    .await
                    .unwrap();
            assert_eq!(saved, ("보존".into(), "builtin:daejo".into()));
        });
    }
}
