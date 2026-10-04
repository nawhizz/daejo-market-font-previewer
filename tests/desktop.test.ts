import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import Database from "better-sqlite3";
import { assertMemoDatabase, backupMemoDatabase, getDesktopDatabasePath } from "../src/lib/db/desktop-tools";
import { getDesktopDatabase } from "../src/lib/desktop-db";

let directory: string;
let source: string;
let client: Database.Database;
const migration = readFileSync("src-tauri/migrations/0001_memos.sql", "utf8");

beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "market-font-desktop-"));
    source = join(directory, "source.sqlite");
    client = new Database(source);
    client.pragma("journal_mode = WAL");
    client.exec(migration);
    client.prepare("INSERT INTO memos VALUES (?, ?, ?, ?, ?, ?)").run(
        "existing-memo", "기존 메모\n시장", JSON.stringify({ color: "#123456", fontSize: "56px", fontWeight: "bold", fontStyle: "italic", lineHeight: 1.5, letterSpacing: "0em" }),
        "#FFFFFF", "방문객", "2026-10-04T00:00:00.000Z",
    );
});

afterEach(() => {
    client.close();
    rmSync(directory, { recursive: true, force: true });
});

test("desktop migrations repeat safely and preserve existing rows", () => {
    const before = client.prepare("SELECT * FROM memos").all();
    client.exec(migration);
    client.exec(migration);
    assertMemoDatabase(client);
    assert.deepEqual(client.prepare("SELECT * FROM memos").all(), before);
});

test("import CLI preserves committed WAL data, original DB and refuses overwrite", () => {
    const appConfig = join(directory, "app-config");
    const destination = getDesktopDatabasePath(appConfig);
    const run = () => spawnSync(process.execPath, ["--import", "tsx", "scripts/import-desktop-db.ts", "--app-config-dir", appConfig],
        { encoding: "utf8", env: { ...process.env, SQLITE_DB_PATH: source } });
    assert.ok(existsSync(source + "-wal"));
    const before = client.prepare("SELECT * FROM memos").all();
    const result = run();
    assert.equal(result.status, 0, result.stderr);
    const imported = new Database(destination);
    try {
        imported.exec(migration);
        assertMemoDatabase(imported);
        assert.deepEqual(imported.prepare("SELECT * FROM memos").all(), before);
        imported.prepare("INSERT INTO memos SELECT 'new', content, styles, bg_color, author_name, created_at FROM memos LIMIT 1").run();
        assert.notEqual(run().status, 0, "existing target must not be overwritten");
        assert.equal((imported.prepare("SELECT count(*) AS count FROM memos").get() as { count: number }).count, 2);
    } finally { imported.close(); }
    assert.deepEqual(client.prepare("SELECT * FROM memos").all(), before);
});

test("missing, corrupt and incompatible imports do not create target DBs", async () => {
    const destination = join(directory, "target.sqlite");
    await assert.rejects(backupMemoDatabase(join(directory, "missing.sqlite"), destination));
    const corrupt = join(directory, "corrupt.sqlite");
    writeFileSync(corrupt, "invalid SQLite");
    await assert.rejects(backupMemoDatabase(corrupt, destination));
    const incompatible = new Database(join(directory, "incompatible.sqlite"));
    incompatible.exec("CREATE TABLE memos(id INTEGER)");
    incompatible.close();
    await assert.rejects(backupMemoDatabase(join(directory, "incompatible.sqlite"), destination), /Incompatible/);
    assert.equal(existsSync(destination), false);
    await assert.rejects(backupMemoDatabase(source, source), /must differ/);
});

test("desktop backup CLI makes a consistent independent snapshot", async () => {
    const appConfig = join(directory, "app-config");
    await backupMemoDatabase(source, getDesktopDatabasePath(appConfig));
    const snapshot = join(directory, "backup.sqlite");
    const args = ["--import", "tsx", "scripts/backup-desktop-db.ts", snapshot, "--app-config-dir", appConfig];
    const result = spawnSync(process.execPath, args, { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const backup = new Database(snapshot, { readonly: true });
    try {
        assert.equal(backup.pragma("integrity_check", { simple: true }), "ok");
        assert.deepEqual(backup.prepare("SELECT * FROM memos").all(), client.prepare("SELECT * FROM memos").all());
    } finally { backup.close(); }
    assert.notEqual(spawnSync(process.execPath, args).status, 0);
});

test("ordinary browser cannot silently create a substitute database", async () => {
    await assert.rejects(getDesktopDatabase(), /설치된 Market Font Lab 앱/);
});
