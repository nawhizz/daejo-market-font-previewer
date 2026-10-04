import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import Database from "better-sqlite3";

if (process.platform !== "win32") throw new Error("This smoke test targets Windows WebView2.");
const identifier = `com.marketfontlab.smoke-${randomUUID()}`;
const tools = resolve(".tools");
mkdirSync(tools, { recursive: true });
const config = join(tools, "smoke-tauri.json");
writeFileSync(config, JSON.stringify({
    identifier,
    build: { beforeBuildCommand: "" },
    app: {
        windows: [{ label: "main", title: "Market Font Lab smoke", width: 1280, height: 800, visible: false }],
        security: { capabilities: ["main-window", { identifier: "smoke-close", windows: ["main"], permissions: ["core:window:allow-close"] }] },
    },
    bundle: { active: false },
}));

const result = spawnSync(process.execPath, ["scripts/run-native.mjs", "build", "--debug", "--no-bundle", "--config", config], { stdio: "inherit" });
assert.equal(result.status, 0, "Build the static frontend with npm run build before running this test.");
const appConfig = resolve(process.env.APPDATA, identifier);
const appLocal = resolve(process.env.LOCALAPPDATA, identifier);
assert.equal(existsSync(appConfig), false, "Smoke DB must be a fresh, isolated directory.");
assert.equal(existsSync(appLocal), false, "Smoke WebView profile must be isolated.");
const databasePath = join(appConfig, "market-font-lab.sqlite");
const executable = resolve("src-tauri/target/debug/market-font-lab.exe");
const port = 9239;
let application;
let browser;
let context;
let page;
const pageErrors = [];
const externalRequests = [];

async function launch() {
    application = spawn(executable, [], {
        windowsHide: true,
        env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` },
        stdio: "ignore",
    });
    let ready = false;
    for (let attempt = 0; attempt < 150; attempt++) {
        if (application.exitCode !== null) throw new Error(`Native app exited: ${application.exitCode}`);
        try {
            await fetch(`http://127.0.0.1:${port}/json/version`);
            ready = true;
            break;
        } catch { await new Promise(resolve => setTimeout(resolve, 200)); }
    }
    assert.ok(ready, "WebView2 debugger did not become ready.");
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    context = browser.contexts()[0];
    page = context.pages()[0];
    if (!page) page = await context.waitForEvent("page", { timeout: 10000 });
    console.log(`Native WebView attached: ${page.url()}`);
    page.on("pageerror", error => pageErrors.push(error.message));
    context.on("request", request => {
        const host = new URL(request.url()).hostname;
        if (host && host !== "tauri.localhost" && host !== "ipc.localhost") externalRequests.push(request.url());
    });
    await page.getByRole("link", { name: "은평대조어울림체 체험하기" }).waitFor();
    await context.setOffline(true);
    await page.reload();
    await page.getByRole("link", { name: "은평대조어울림체 체험하기" }).waitFor();
    console.log("Offline home loaded.");
}

async function stop() {
    if (application?.pid && application.exitCode === null) {
        spawnSync("taskkill", ["/PID", String(application.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
        await new Promise(resolve => application.once("exit", resolve));
    }
    if (browser) await browser.close().catch(() => {});
    browser = undefined;
    application = undefined;
}

async function enterExperience() {
    await page.getByRole("link", { name: "은평대조어울림체 체험하기" }).click();
    await page.getByTestId("input-memo-content").waitFor();
}

async function closeNormally() {
    const exited = new Promise(resolve => application.once("exit", resolve));
    await page.evaluate(() => window.__TAURI_INTERNALS__.invoke("plugin:window|close", { label: "main" }));
    await Promise.race([exited, new Promise((_, reject) => setTimeout(() => reject(new Error("Normal close did not finish.")), 10000))]);
    await browser.close().catch(() => {});
    browser = undefined;
    application = undefined;
}

async function toggleSettingsEvent() {
    // Exercise the Tauri event bridge, not a physical keyboard or OS hotkey.
    await page.locator('[data-testid="font-settings-dialog"][data-shortcut-ready="true"]').waitFor({ state: "attached" });
    await page.evaluate(() => window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event: "font-settings-toggle", payload: null }));
}

async function settingsSaved() {
    await page.getByTestId("settings-status").filter({ hasText: "설정이 저장되었습니다." }).waitFor();
}

try {
    await launch();
    let dialog = page.getByTestId("font-settings-dialog");
    await page.getByRole("button", { name: "폰트 설정 열기", exact: true }).click();
    await dialog.waitFor({ state: "visible" });
    await settingsSaved();
    assert.equal(await page.getByTestId("text-fontsize-value").innerText(), "56px");
    const initial = new Database(databasePath, { readonly: true });
    try {
        const row = initial.prepare("SELECT * FROM app_settings WHERE id = 1").get();
        assert.equal(JSON.parse(row.styles).fontSize, "56px");
        assert.equal(row.bg_color, "#FFFFFF");
        assert.equal(initial.prepare("SELECT count(*) AS count FROM memos").get().count, 0);
    } finally { initial.close(); }
    await page.getByRole("button", { name: "폰트 설정 닫기", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await toggleSettingsEvent();
    await dialog.waitFor({ state: "visible" });
    await page.getByTestId("button-bgcolor-민트").click();
    await page.getByTestId("button-fontcolor-파랑").click();
    await page.getByTestId("button-toggle-bold").click();
    await page.getByTestId("button-decrease-fontsize").click();
    await page.getByTestId("button-decrease-fontsize").click();
    await settingsSaved();
    assert.equal(await page.getByTestId("text-fontsize-value").innerText(), "48px");
    await page.screenshot({ path: join(tools, "native-settings.png") });
    await toggleSettingsEvent();
    await dialog.waitFor({ state: "hidden" });
    await enterExperience();
    assert.equal(await page.getByTestId("button-toggle-settings").count(), 0, "Gear belongs only on the home screen.");
    let editor = page.getByTestId("input-memo-content");
    const author = page.getByPlaceholder("작성자 이름");
    assert.equal(await editor.evaluate(element => getComputedStyle(element).fontSize), "48px");
    assert.equal(await editor.evaluate(element => getComputedStyle(element).color), "rgb(25, 118, 210)");
    await editor.fill("시장\n오프라인 테스트");
    await author.fill("방문객");
    await toggleSettingsEvent();
    await dialog.waitFor({ state: "visible" });
    await page.getByTestId("button-decrease-fontsize").click();
    await settingsSaved();
    await page.getByRole("button", { name: "폰트 설정 닫기", exact: true }).click();
    assert.equal(await editor.innerText(), "시장\n오프라인 테스트");
    assert.equal(await author.inputValue(), "방문객");
    assert.equal(await editor.evaluate(element => getComputedStyle(element).fontSize), "44px");
    await page.getByRole("button", { name: "저장하기", exact: true }).click();
    await page.getByText("저장되었습니다!", { exact: true }).waitFor();
    assert.equal(await editor.innerText(), "");
    assert.equal(await author.inputValue(), "");
    assert.equal(await editor.evaluate(element => getComputedStyle(element).fontSize), "44px");
    // A second memo keeps the same defaults, without opening settings again.
    await editor.fill("두 번째 메모");
    await page.getByRole("button", { name: "저장하기", exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="input-memo-content"]').innerText === "");
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.fonts.check('44px "DaejoMarket"')));
    assert.ok(await page.evaluate(() => [...document.images].every(image => image.complete && image.naturalWidth > 0)));
    await page.getByAltText("메모 보기", { exact: true }).click();
    await page.locator('[data-testid^="text-memo-content-"]').first().waitFor();
    assert.equal(await page.locator('[data-testid^="text-memo-content-"]').count(), 2);
    assert.deepEqual(await page.locator('[data-testid^="text-memo-content-"]').evaluateAll(elements => elements.map(element => ({ size: getComputedStyle(element).fontSize, color: getComputedStyle(element).color }))), [
        { size: "32px", color: "rgb(25, 118, 210)" }, { size: "32px", color: "rgb(25, 118, 210)" },
    ]);
    assert.equal(await page.locator('[data-testid^="card-memo-"]').first().evaluate(element => getComputedStyle(element).backgroundColor), "rgb(224, 242, 241)");
    await page.screenshot({ path: join(tools, "native-smoke.png") });
    const database = new Database(databasePath, { readonly: true });
    try {
        const rows = database.prepare("SELECT * FROM memos").all();
        assert.equal(rows.length, 2);
        for (const row of rows) {
            assert.equal(row.bg_color, "#E0F2F1");
            const styles = JSON.parse(row.styles);
            assert.equal(styles.color, "#1976D2");
            assert.equal(styles.fontWeight, "bold");
            assert.equal(styles.fontSize, "44px");
        }
    } finally { database.close(); }
    await stop();
    await launch();
    dialog = page.getByTestId("font-settings-dialog");
    editor = page.getByTestId("input-memo-content");
    await enterExperience();
    assert.equal(await editor.evaluate(element => getComputedStyle(element).fontSize), "44px");
    await toggleSettingsEvent();
    await dialog.waitFor({ state: "visible" });
    await page.getByTestId("button-fontcolor-빨강").click();
    await page.getByTestId("button-bgcolor-복숭아").click();
    // Reduce below the list size: every card must still be 32px.
    for (let i = 0; i < 7; i++) await page.getByTestId("button-decrease-fontsize").click();
    await settingsSaved();
    assert.equal(await page.getByTestId("text-fontsize-value").innerText(), "16px");
    await page.getByRole("button", { name: "폰트 설정 닫기", exact: true }).click();
    await editor.fill("새 설정 메모");
    await page.getByRole("button", { name: "저장하기", exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="input-memo-content"]').innerText === "");
    await page.getByAltText("메모 보기", { exact: true }).click();
    await page.locator('[data-testid^="text-memo-content-"]').first().waitFor();
    await page.reload();
    await page.locator('[data-testid^="text-memo-content-"]').first().waitFor();
    assert.equal(await page.locator('[data-testid^="text-memo-content-"]').count(), 3);
    const cards = await page.locator('[data-testid^="text-memo-content-"]').evaluateAll(elements => elements.map(element => ({ text: element.innerText, size: getComputedStyle(element).fontSize, color: getComputedStyle(element).color })));
    assert.ok(cards.every(card => card.size === "32px"));
    assert.equal(cards.find(card => card.text === "시장\n오프라인 테스트").color, "rgb(25, 118, 210)");
    assert.equal(cards.find(card => card.text === "새 설정 메모").color, "rgb(211, 47, 47)");
    await toggleSettingsEvent();
    await dialog.waitFor({ state: "visible" });
    // Queue many writes and immediately request native close: it must flush before exiting.
    await page.evaluate(() => {
        for (let i = 0; i < 20; i++) document.querySelector(`[data-testid="button-fontcolor-${i % 2 ? "초록" : "파랑"}"]`).click();
    });
    await closeNormally();
    await launch();
    dialog = page.getByTestId("font-settings-dialog");
    editor = page.getByTestId("input-memo-content");
    await enterExperience();
    assert.equal(await editor.evaluate(element => getComputedStyle(element).color), "rgb(56, 142, 60)");
    assert.equal(await editor.evaluate(element => getComputedStyle(element).fontSize), "16px");
    await page.getByAltText("메모 보기", { exact: true }).click();
    await page.locator('[data-testid^="text-memo-content-"]').first().waitFor();
    assert.equal(await page.locator('[data-testid^="text-memo-content-"]').count(), 3);
    await page.getByAltText("처음으로", { exact: true }).click();
    await enterExperience();
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.clock.install();
    await editor.fill("입력 중");
    await page.clock.fastForward(19000);
    assert.match(page.url(), /\/experience\//);
    await toggleSettingsEvent();
    await dialog.waitFor({ state: "visible" });
    await page.clock.fastForward(60000);
    assert.match(page.url(), /\/experience\//, "Settings dialog pauses inactivity navigation.");
    await page.getByRole("button", { name: "폰트 설정 닫기", exact: true }).click();
    await page.clock.fastForward(19000);
    assert.match(page.url(), /\/experience\//);
    await editor.fill("계속 입력 중");
    await page.clock.fastForward(19000);
    assert.match(page.url(), /\/experience\//);
    await page.clock.fastForward(2000);
    await page.getByRole("link", { name: "은평대조어울림체 체험하기" }).waitFor();
    assert.deepEqual(pageErrors, []);
    assert.deepEqual(externalRequests, []);
    console.log("Native smoke passed: home settings modal, Tauri event bridge, persisted defaults/autosave/restart/close flush, multiple memos and historic colors, fixed 32px list, offline assets/routes, direct reload and paused inactivity timer. Physical keyboard hotkeys require a separate check.");
} catch (error) {
    console.error("Native smoke failure:", error);
    throw error;
} finally {
    await stop();
    // Only remove this run's unique test directories, never production data.
    for (const [root, target] of [[process.env.APPDATA, appConfig], [process.env.LOCALAPPDATA, appLocal]]) {
        assert.equal(target, resolve(root, identifier));
        assert.ok(identifier.startsWith("com.marketfontlab.smoke-"));
        rmSync(target, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
}
