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
    app: { windows: [{ label: "main", title: "Market Font Lab smoke", width: 1280, height: 800, visible: false }] },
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

try {
    await launch();
    await enterExperience();
    await page.getByAltText("메모 보기", { exact: true }).click();
    await page.getByTestId("container-no-memos").waitFor();
    await page.getByAltText("처음으로", { exact: true }).click();
    await enterExperience();
    const editor = page.getByTestId("input-memo-content");
    await page.keyboard.press("Control+Shift+P");
    await page.getByTestId("button-bgcolor-민트").click();
    await page.getByTestId("button-fontcolor-파랑").click();
    await page.getByTestId("button-toggle-bold").click();
    await page.getByTestId("button-decrease-fontsize").click();
    await editor.fill("시장\n오프라인 테스트");
    await page.getByPlaceholder("작성자 이름").fill("방문객");
    await page.getByRole("button", { name: "저장하기", exact: true }).click();
    await page.getByText("저장되었습니다!", { exact: true }).waitFor();
    assert.equal(await editor.innerText(), "");
    assert.equal(await page.getByPlaceholder("작성자 이름").inputValue(), "");
    assert.equal(await page.getByTestId("text-fontsize-value").innerText(), "56px");
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.fonts.check('56px "DaejoMarket"')));
    assert.ok(await page.evaluate(() => [...document.images].every(image => image.complete && image.naturalWidth > 0)));
    await page.getByAltText("메모 보기", { exact: true }).click();
    await page.locator('[data-testid^="text-memo-content-"]').waitFor();
    assert.equal(await page.locator('[data-testid^="text-memo-content-"]').innerText(), "시장\n오프라인 테스트");
    await page.screenshot({ path: join(tools, "native-smoke.png") });
    const database = new Database(databasePath, { readonly: true });
    try {
        const row = database.prepare("SELECT * FROM memos").get();
        assert.equal(row.author_name, "방문객");
        assert.equal(row.bg_color, "#E0F2F1");
        const styles = JSON.parse(row.styles);
        assert.equal(styles.color, "#1976D2");
        assert.equal(styles.fontWeight, "bold");
        assert.equal(styles.fontSize, "52px");
    } finally { database.close(); }
    await stop();
    await launch();
    await enterExperience();
    await page.getByAltText("메모 보기", { exact: true }).click();
    await page.locator('[data-testid^="text-memo-content-"]').waitFor();
    await page.reload(); // Direct route reopening must work without a Next.js server.
    await page.locator('[data-testid^="text-memo-content-"]').waitFor();
    assert.equal(await page.locator('[data-testid^="text-memo-content-"]').count(), 1);
    await page.getByAltText("처음으로", { exact: true }).click();
    await enterExperience();
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.clock.install();
    await page.getByTestId("input-memo-content").fill("입력 중");
    await page.clock.fastForward(19000);
    assert.match(page.url(), /\/experience\//);
    await page.getByTestId("input-memo-content").fill("계속 입력 중");
    await page.clock.fastForward(19000);
    assert.match(page.url(), /\/experience\//);
    await page.clock.fastForward(2000);
    await page.getByRole("link", { name: "은평대조어울림체 체험하기" }).waitFor();
    assert.deepEqual(pageErrors, []);
    assert.deepEqual(externalRequests, []);
    console.log("Native smoke passed: offline routes/assets, SQLite save, style/reset, restart, direct reload, 1024x768 and inactivity timer.");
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
