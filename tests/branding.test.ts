import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import Database from "better-sqlite3";
import { createBrandService, DEFAULT_BRAND, DEFAULT_BRAND_IMAGES, loadBrandImages, brandSchema } from "../src/lib/branding";
import { createMemoService, type MemoDatabase } from "../src/lib/memo-service";
import { DEFAULT_APP_SETTINGS } from "../src/lib/app-settings";
import { backupMemoDatabase } from "../src/lib/db/desktop-tools";
import { runAppMutation } from "../src/lib/app-operations";

let directory: string;
let client: Database.Database;
let database: MemoDatabase;
beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "market-branding-"));
    client = new Database(join(directory, "app.sqlite"));
    for (const migration of ["0001_memos.sql", "0002_app_settings.sql"]) client.exec(readFileSync(`src-tauri/migrations/${migration}`, "utf8"));
    client.prepare("INSERT INTO memos VALUES ('legacy', '기존 메모', ?, '#FFFFFF', NULL, '2026-10-04')").run(JSON.stringify(DEFAULT_APP_SETTINGS.styles));
    client.exec(readFileSync("drizzle/0001_stormy_layla_miller.sql", "utf8"));
    client.exec(readFileSync("src-tauri/migrations/0003_branding.sql", "utf8"));
    client.exec(readFileSync("src-tauri/migrations/0004_experience_buttons.sql", "utf8"));
    database = {
        async execute(query, values = []) { return client.prepare(query).run(...values); },
        async select<T>(query: string, values: unknown[] = []) { return client.prepare(query).all(...values) as T; },
    };
});
afterEach(() => { client.close(); rmSync(directory, { recursive: true, force: true }); });

test("upgrade preserves legacy memos and styles while assigning the original font", async () => {
    const brand = createBrandService(async () => database);
    assert.deepEqual(await brand.getSettings(), DEFAULT_BRAND);
    const memos = await createMemoService(async () => database, text => text).getMemos();
    assert.equal(memos[0].fontId, "builtin:daejo");
    assert.deepEqual(memos[0].styles, DEFAULT_APP_SETTINGS.styles);
    assert.equal(await brand.font("builtin:daejo"), "DaejoMarket");
    assert.equal(await brand.image(DEFAULT_BRAND.homeBackgroundId), "/images/home-banner.svg");
    assert.deepEqual(await loadBrandImages(await brand.getSettings(), brand.image), DEFAULT_BRAND_IMAGES);
    assert.equal((client.prepare("SELECT count(*) AS n FROM app_settings").get() as { n: number }).n, 1);
});

test("button migration preserves legacy branding, selections, memos and corrupt JSON", async () => {
    const migration = readFileSync("src-tauri/migrations/0004_experience_buttons.sql", "utf8");
    const legacy = Object.fromEntries(Object.entries(DEFAULT_BRAND).filter(([key]) => !["experienceBackButtonId", "experienceMemoButtonId", "experienceSaveButtonId"].includes(key)));
    const previous = { ...legacy, title: "기존 체험", homeButtonId: "custom-home", experienceBackButtonId: "custom-back" };
    client.prepare("UPDATE brand_settings SET settings = ?").run(JSON.stringify(previous));
    client.exec(migration);
    const upgraded = await createBrandService(async () => database).getSettings();
    assert.deepEqual(upgraded, { ...DEFAULT_BRAND, ...previous });
    const before = client.prepare("SELECT settings FROM brand_settings").get();
    client.exec(migration);
    assert.deepEqual(client.prepare("SELECT settings FROM brand_settings").get(), before);
    assert.equal((client.prepare("SELECT count(*) AS n FROM memos").get() as { n: number }).n, 1);
    client.prepare("UPDATE brand_settings SET settings = 'broken'").run();
    client.exec(migration);
    assert.equal((client.prepare("SELECT settings FROM brand_settings").get() as { settings: string }).settings, "broken");
});

test("assets survive complete backup and restore, and corrupt brand settings are never rewritten", async () => {
    client.prepare("INSERT INTO assets VALUES ('image', 'image', 'home.png', 'image/png', 'aGVsbG8=')").run();
    const settings = { ...DEFAULT_BRAND, homeBackgroundId: "image", title: "새 체험" };
    client.prepare("UPDATE brand_settings SET settings = ?").run(JSON.stringify(settings));
    const service = createBrandService(async () => database);
    assert.equal(await service.image("image"), "data:image/png;base64,aGVsbG8=");
    const snapshot = join(directory, "backup.sqlite");
    await backupMemoDatabase(join(directory, "app.sqlite"), snapshot);
    const restored = new Database(snapshot, { readonly: true });
    try {
        for (const table of ["memos", "assets", "brand_settings", "app_settings"]) assert.deepEqual(restored.prepare(`SELECT * FROM ${table}`).all(), client.prepare(`SELECT * FROM ${table}`).all());
    } finally { restored.close(); }
    client.prepare("UPDATE brand_settings SET settings = 'broken'").run();
    await assert.rejects(service.getSettings());
    assert.equal((client.prepare("SELECT settings FROM brand_settings").get() as { settings: string }).settings, "broken");
});

test("memo font snapshots remain independent of subsequent brand changes", async () => {
    const font = "12345678-1234-1234-1234-123456789abc";
    client.prepare("INSERT INTO assets VALUES (?, 'font', 'custom.ttf', 'font/ttf', 'AAEAAA==')").run(font);
    const service = createMemoService(async () => database, text => text);
    const data = new FormData();
    data.set("content", "새 폰트 메모"); data.set("styles", JSON.stringify(DEFAULT_APP_SETTINGS.styles)); data.set("bgColor", "#FFFFFF"); data.set("fontId", font);
    assert.equal((await service.saveMemo(data)).success, true);
    client.prepare("UPDATE brand_settings SET settings = ?").run(JSON.stringify(DEFAULT_BRAND));
    const memos = await service.getMemos();
    assert.equal(memos.find(memo => memo.content === "새 폰트 메모")?.fontId, font);
    data.set("fontId", "00000000-0000-0000-0000-000000000000");
    assert.equal((await service.saveMemo(data)).success, false);
    assert.equal((await service.getMemos()).length, 2);
});

test("asset failures can be retried and wrong asset kinds are rejected", async () => {
    const service = createBrandService(async () => database);
    await assert.rejects(service.image("missing"));
    client.prepare("INSERT INTO assets VALUES ('missing', 'image', 'home.png', 'image/png', 'aGVsbG8=')").run();
    assert.equal(await service.image("missing"), "data:image/png;base64,aGVsbG8=");
    client.prepare("INSERT INTO assets VALUES ('font', 'font', 'font.ttf', 'font/ttf', 'AAEAAA==')").run();
    await assert.rejects(service.image("font"));
    assert.equal(brandSchema.safeParse({ ...DEFAULT_BRAND, title: " " }).success, false);
});

test("file metadata restores original names without reading image data and permits retry", async () => {
    const queries: string[] = [];
    const service = createBrandService(async () => ({ ...database, async select<T>(query: string, values?: unknown[]) { queries.push(query); return database.select<T>(query, values); } }));
    assert.equal((await service.fileInfo(DEFAULT_BRAND.homeBackgroundId)).name, "home-banner.svg");
    assert.equal((await service.fileInfo(DEFAULT_BRAND.fontId)).name, "EPDJ_FONT.ttf");
    assert.deepEqual(queries, []);
    await assert.rejects(service.fileInfo("image"));
    client.prepare("INSERT INTO assets VALUES ('image', 'image', '선택한 배경.png', 'image/png', 'aGVsbG8=')").run();
    assert.deepEqual(await service.fileInfo("image"), { id: "image", kind: "image", name: "선택한 배경.png", mime: "image/png" });
    assert.ok(queries.every(query => !/\bdata\b/.test(query)));
});

test("shared mutation queue settles old saves before resets and recovers after failures", async () => {
    const events: string[] = [];
    let release!: () => void;
    const blocker = new Promise<void>(resolve => { release = resolve; });
    const save = runAppMutation(async () => { events.push("saving"); await blocker; events.push("saved"); });
    const reset = runAppMutation(async () => { events.push("reset"); });
    await Promise.resolve(); assert.deepEqual(events, ["saving"]);
    release(); await Promise.all([save, reset]); assert.deepEqual(events, ["saving", "saved", "reset"]);
    await assert.rejects(runAppMutation(async () => { throw new Error("failure"); }));
    await runAppMutation(async () => { events.push("retry"); });
    assert.equal(events.at(-1), "retry");
});
