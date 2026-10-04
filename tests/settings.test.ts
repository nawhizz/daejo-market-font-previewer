import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import Database from "better-sqlite3";
import { appSettingsSchema, createSettingsService, createSettingsStore, DEFAULT_APP_SETTINGS, type AppSettings } from "../src/lib/app-settings";
import { backupMemoDatabase } from "../src/lib/db/desktop-tools";

const migration = readFileSync("src-tauri/migrations/0002_app_settings.sql", "utf8");
let directory: string;
let client: Database.Database;
let service: ReturnType<typeof createSettingsService>;
beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "market-font-settings-"));
    client = new Database(join(directory, "test.sqlite"));
    client.exec(readFileSync("src-tauri/migrations/0001_memos.sql", "utf8"));
    client.exec(migration);
    service = createSettingsService(async () => ({
        async execute(query, values = []) { return client.prepare(query).run(...values); },
        async select<T>(query: string, values: unknown[] = []) { return client.prepare(query).all(...values) as T; },
    }));
});
afterEach(() => { client.close(); rmSync(directory, { recursive: true, force: true }); });

test("fresh migration creates the exact application defaults once", async () => {
    assert.deepEqual(await service.getSettings(), DEFAULT_APP_SETTINGS);
    client.exec(migration);
    assert.equal((client.prepare("SELECT count(*) AS count FROM app_settings").get() as { count: number }).count, 1);
});

test("settings survive service recreation, repeated migration and backup without changing memos", async () => {
    client.prepare("INSERT INTO memos VALUES (?, ?, ?, ?, ?, ?)").run("old", "기존 메모", JSON.stringify(DEFAULT_APP_SETTINGS.styles), "#FFFFFF", null, "2026-10-04");
    const memos = client.prepare("SELECT * FROM memos").all();
    const settings: AppSettings = { ...DEFAULT_APP_SETTINGS, styles: { ...DEFAULT_APP_SETTINGS.styles, fontSize: "20px", color: "#1976D2", fontWeight: "bold" }, bgColor: "#E0F2F1" };
    await service.saveSettings(settings);
    client.exec(migration);
    assert.deepEqual(await service.getSettings(), settings);
    assert.deepEqual(client.prepare("SELECT * FROM memos").all(), memos);
    const destination = join(directory, "backup.sqlite");
    await backupMemoDatabase(join(directory, "test.sqlite"), destination);
    const backup = new Database(destination, { readonly: true });
    try { assert.deepEqual(backup.prepare("SELECT * FROM app_settings").all(), client.prepare("SELECT * FROM app_settings").all()); }
    finally { backup.close(); }
});

test("invalid writes and corrupted stored JSON cannot silently replace settings", async () => {
    await assert.rejects(service.saveSettings({ ...DEFAULT_APP_SETTINGS, styles: { ...DEFAULT_APP_SETTINGS.styles, fontSize: "200px" } }));
    assert.deepEqual(await service.getSettings(), DEFAULT_APP_SETTINGS);
    client.prepare("UPDATE app_settings SET styles = ?").run("broken JSON");
    await assert.rejects(service.getSettings());
    assert.equal((client.prepare("SELECT styles FROM app_settings").get() as { styles: string }).styles, "broken JSON");
});

test("rapid updates write in order and flush waits for the latest settings", async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const writes: AppSettings[] = [];
    const store = createSettingsStore({
        getSettings: async () => appSettingsSchema.parse(DEFAULT_APP_SETTINGS),
        async saveSettings(settings) { if (!writes.length) await gate; writes.push(settings); },
    });
    await store.load();
    store.update(current => ({ ...current, styles: { ...current.styles, fontSize: "52px" } }));
    store.update(current => ({ ...current, styles: { ...current.styles, fontSize: "48px" } }));
    store.update(current => ({ ...current, bgColor: "#E0F2F1" }));
    let flushed = false;
    const flush = store.flush().then(() => { flushed = true; });
    await Promise.resolve();
    assert.equal(flushed, false);
    assert.equal(store.getSnapshot().status, "saving");
    release(); await flush;
    assert.deepEqual(writes.map(value => value.styles.fontSize), ["52px", "48px", "48px"]);
    assert.equal(writes[2].bgColor, "#E0F2F1");
    assert.equal(store.getSnapshot().status, "saved");
});

test("failed autosave stays visible, blocks flush and retry saves the latest selection", async () => {
    let fail = true;
    const store = createSettingsStore({ getSettings: service.getSettings, async saveSettings(value) { if (fail) throw new Error("write failed"); await service.saveSettings(value); } });
    await store.load();
    store.update(current => ({ ...current, bgColor: "#E0F2F1" }));
    await assert.rejects(store.flush(), /설정 저장에 실패/);
    assert.equal(store.getSnapshot().settings?.bgColor, "#E0F2F1");
    assert.deepEqual(await service.getSettings(), DEFAULT_APP_SETTINGS);
    fail = false; await store.retry(); await store.flush();
    assert.equal((await service.getSettings()).bgColor, "#E0F2F1");
});

test("an older failure does not mask a newer successful update", async () => {
    let writes = 0;
    const store = createSettingsStore({ getSettings: service.getSettings, async saveSettings(value) { if (++writes === 1) throw new Error("old failure"); await service.saveSettings(value); } });
    await store.load();
    store.update(current => ({ ...current, bgColor: "#E0F2F1" }));
    store.update(current => ({ ...current, bgColor: "#FFE0B2" }));
    await store.flush();
    assert.equal(store.getSnapshot().status, "saved");
    assert.equal((await service.getSettings()).bgColor, "#FFE0B2");
});

test("load failure is retriable and cannot start writing defaults", async () => {
    let fail = true;
    const store = createSettingsStore({ async getSettings() { if (fail) throw new Error("read failed"); return service.getSettings(); }, saveSettings: service.saveSettings });
    await store.load();
    assert.equal(store.getSnapshot().status, "error");
    assert.throws(() => store.update(current => current), /먼저 불러/);
    fail = false; await store.retry();
    assert.deepEqual(store.getSnapshot().settings, DEFAULT_APP_SETTINGS);
});
