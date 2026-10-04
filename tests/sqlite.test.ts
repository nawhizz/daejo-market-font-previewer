import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { JSDOM } from "jsdom";
import { createMemoService, type MemoDatabase } from "../src/lib/memo-service";
import { closeDatabase, getDatabase, openDatabase } from "../src/lib/db";
import { migrateDatabase } from "../src/lib/db/migrate";
import { getDatabasePath } from "../src/lib/db/path";
import { memos, type Memo } from "../src/lib/db/schema";

const dom = new JSDOM("");
Object.assign(globalThis, { window: dom.window, document: dom.window.document });
const service = import("../src/lib/sanitize-memo").then(({ sanitizeMemoContent }) => createMemoService(async () => {
    const { client } = getDatabase();
    return {
        async execute(query: string, values: unknown[] = []) { return client.prepare(query).run(...values); },
        async select<T>(query: string, values: unknown[] = []) { return client.prepare(query).all(...values) as T; },
    } satisfies MemoDatabase;
}, sanitizeMemoContent));

async function saveMemo(data: FormData) { return (await service).saveMemo(data); }
async function getMemos() { return (await service).getMemos(); }

const styles: Memo["styles"] = {
    color: "#123456", fontSize: "56px", fontWeight: "bold", fontStyle: "italic",
    lineHeight: 1.5, letterSpacing: "0.1em",
};
const originalPath = process.env.SQLITE_DB_PATH;
let directory: string;
let databasePath: string;

function form(content = "대조시장\n안녕하세요", authorName = "방문객") {
    const data = new FormData();
    data.set("content", content);
    data.set("styles", JSON.stringify(styles));
    data.set("bgColor", "#FFE0B2");
    data.set("authorName", authorName);
    return data;
}

beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "market-font-sqlite-test-"));
    databasePath = join(directory, "nested", "test.sqlite");
    process.env.SQLITE_DB_PATH = databasePath;
    migrateDatabase();
});

afterEach(() => {
    closeDatabase();
    if (originalPath === undefined) delete process.env.SQLITE_DB_PATH;
    else process.env.SQLITE_DB_PATH = originalPath;
    rmSync(directory, { recursive: true, force: true });
});

test("migration initializes an empty database with index and WAL", async () => {
    assert.ok(existsSync(databasePath));
    assert.deepEqual(await getMemos(), []);
    const { client } = getDatabase();
    assert.equal(client.pragma("journal_mode", { simple: true }), "wal");
    assert.equal(client.pragma("busy_timeout", { simple: true }), 5000);
    assert.ok(client.prepare("SELECT name FROM sqlite_master WHERE name = 'idx_memos_created_at'").get());
    assert.equal(getDatabase(), getDatabase(), "connection is reused");
});

test("save and read preserve Korean, line breaks, styles and return formats", async () => {
    const result = await saveMemo(form());
    assert.equal(result.success, true);
    assert.equal(result.data.length, 1);
    const row = result.data[0];
    assert.match(row.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(row.created_at, new Date(row.created_at).toISOString());
    assert.deepEqual(row.styles, styles);
    assert.equal(row.bg_color, "#FFE0B2");
    assert.deepEqual(await getMemos(), [{
        id: row.id, content: "대조시장\n안녕하세요", styles,
        bgColor: "#FFE0B2", authorName: "방문객", createdAt: row.created_at, fontId: "builtin:daejo",
    }]);
    const raw = getDatabase().client.prepare("SELECT styles FROM memos").get() as { styles: string };
    assert.deepEqual(JSON.parse(raw.styles), styles);
});

test("missing author is stored as NULL and HTML is removed", async () => {
    const data = form('<b>안녕</b><script>alert("x")</script>\n시장', "");
    data.delete("authorName");
    assert.equal((await saveMemo(data)).success, true);
    const [memo] = await getMemos();
    assert.equal(memo.content, "안녕\n시장");
    assert.equal(memo.authorName, null);
});

test("sanitized content preserves literal ampersands, angle brackets and newlines", async () => {
    assert.equal((await saveMemo(form('가격 < 100 & 시장\n<b>굵게</b> &lt;literal&gt;'))).success, true);
    assert.equal((await getMemos())[0].content, '가격 < 100 & 시장\n굵게 <literal>');
});

test("memos are returned newest first without a result limit", async () => {
    const { db } = getDatabase();
    for (let i = 0; i < 105; i++) {
        db.insert(memos).values({
            id: `fixture-${i}`, content: String(i), styles,
            bgColor: "#FFFFFF", createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
        }).run();
    }
    const rows = await getMemos();
    assert.equal(rows.length, 105);
    assert.equal(rows[0].content, "104");
    assert.equal(rows[104].content, "0");
});

test("repeated migrations and closing/reopening preserve saved memos", async () => {
    assert.equal((await saveMemo(form())).success, true);
    const before = await getMemos();
    closeDatabase();
    migrateDatabase();
    migrateDatabase();
    assert.deepEqual(await getMemos(), before);
});

for (const invalid of ["json", "missing styles", "color", "font size", "extra style", "background", "author"]) {
    test(`invalid ${invalid} fails validation without inserting a memo`, async t => {
        t.mock.method(console, "error", () => {});
        const data = form();
        if (invalid === "json") data.set("styles", "{broken");
        if (invalid === "missing styles") data.delete("styles");
        if (invalid === "color") data.set("styles", JSON.stringify({ ...styles, color: "red" }));
        if (invalid === "font size") data.set("styles", JSON.stringify({ ...styles, fontSize: "100px" }));
        if (invalid === "extra style") data.set("styles", JSON.stringify({ ...styles, position: "fixed" }));
        if (invalid === "background") data.set("bgColor", "invalid");
        if (invalid === "author") data.set("authorName", "a".repeat(101));
        const result = await saveMemo(data);
        assert.equal(result.success, false);
        if (result.success) throw new Error("Expected validation failure");
        assert.match(result.error, /^Invalid memo data:/);
        assert.deepEqual(await getMemos(), []);
    });
}

test("a missing or uninitialized database is never silently initialized", async t => {
    t.mock.method(console, "error", () => {});
    closeDatabase();
    rmSync(databasePath);
    assert.throws(() => getDatabase(), /npm run db:migrate/);
    assert.equal(existsSync(databasePath), false);
    assert.deepEqual(await saveMemo(form()), { success: false, error: "Failed to save memo" });
    await assert.rejects(getMemos(), /Failed to fetch memos/);
    assert.equal(existsSync(databasePath), false);
    openDatabase(databasePath, true).client.close();
    assert.throws(() => getDatabase(), /not initialized.*db:migrate/);
});

test("write failure returns a safe error and inserts nothing", async t => {
    t.mock.method(console, "error", () => {});
    getDatabase().client.pragma("query_only = ON");
    assert.deepEqual(await saveMemo(form()), { success: false, error: "Failed to save memo" });
    assert.deepEqual(await getMemos(), []);
});

test("relative and absolute database paths resolve consistently", () => {
    process.env.SQLITE_DB_PATH = "./data/example.sqlite";
    assert.equal(getDatabasePath(), resolve("data/example.sqlite"));
    process.env.SQLITE_DB_PATH = databasePath;
    assert.equal(getDatabasePath(), databasePath);
    delete process.env.SQLITE_DB_PATH;
    assert.equal(getDatabasePath(), resolve("data/market-font-lab.sqlite"));
    process.env.SQLITE_DB_PATH = databasePath;
});

test("backup CLI produces a restorable snapshot and refuses overwriting", async () => {
    await saveMemo(form());
    const snapshot = await getMemos();
    const destination = join(directory, "backups", "snapshot.sqlite");
    const run = (output: string) => spawnSync(process.execPath,
        ["--import", "tsx", "scripts/backup-db.ts", output],
        { encoding: "utf8", env: process.env });
    const result = run(destination);
    assert.equal(result.status, 0, result.stderr);
    const restored = openDatabase(destination);
    try {
        assert.deepEqual(restored.db.select().from(memos).all(), snapshot);
        assert.equal(restored.client.pragma("integrity_check", { simple: true }), "ok");
    } finally {
        restored.client.close();
    }
    assert.notEqual(run(destination).status, 0);
    assert.notEqual(run(databasePath).status, 0);
});
