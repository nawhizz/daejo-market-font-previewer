import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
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
        security: { capabilities: ["main-window", { identifier: "smoke-close", windows: ["main"], permissions: ["core:window:allow-close", "core:window:allow-set-size"] }] },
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
const fixtureFiles = [];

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
    await page.getByTestId("home-experience-link").waitFor();
    await context.setOffline(true);
    await page.reload();
    await page.getByTestId("home-experience-link").waitFor();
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
    await page.getByTestId("home-experience-link").click();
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
    await page.getByRole("button", { name: "앱 설정 열기", exact: true }).click();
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
    await page.getByRole("button", { name: "앱 설정 닫기", exact: true }).click();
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
    await page.getByRole("button", { name: "앱 설정 닫기", exact: true }).click();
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
    await page.getByRole("button", { name: "앱 설정 닫기", exact: true }).click();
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

    // Exercise real file inputs and the native transaction with a different font and brand.
    await page.getByRole("button", { name: "앱 설정 열기", exact: true }).click();
    await page.getByRole("tab", { name: "폰트·브랜드", exact: true }).click();
    await page.getByTestId("brand-file-fontId").setInputFiles({ name: "broken.ttf", mimeType: "font/ttf", buffer: Buffer.from("not a font") });
    await page.getByTestId("brand-status").filter({ hasText: "파일을 확인" }).waitFor({ state: "hidden" });
    await page.getByTestId("brand-file-error-fontId").waitFor();
    // PNG updates only the draft preview; cancelling must restore the active image.
    const originalBackground = await page.getByTestId("home-background-image").getAttribute("src");
    await page.getByTestId("brand-file-homeBackgroundId").setInputFiles({ name: "test-background.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aAn8AAAAASUVORK5CYII=", "base64") });
    await page.getByTestId("brand-status").filter({ hasText: "파일을 확인" }).waitFor({ state: "hidden" });
    assert.equal(await page.getByTestId("brand-filename-homeBackgroundId").innerText(), "test-background.png");
    assert.match(await page.getByTestId("brand-preview-image-homeBackgroundId").getAttribute("src"), /^data:image\/png;base64,/);
    assert.equal(await page.getByTestId("home-background-image").getAttribute("src"), originalBackground);
    await page.getByTestId("brand-cancel").click();
    assert.equal(await page.getByTestId("brand-preview-image-homeBackgroundId").getAttribute("src"), originalBackground);
    assert.equal(await page.getByTestId("brand-apply").isDisabled(), true);
    await page.getByTestId("brand-file-fontId").setInputFiles(resolve("public/fonts/Pretendard-Regular.woff"));
    await page.getByTestId("brand-status").filter({ hasText: "파일을 확인" }).waitFor({ state: "hidden" });
    assert.equal(await page.getByTestId("brand-filename-fontId").innerText(), "Pretendard-Regular.woff");
    const chosenNames = {};
    for (const key of ["homeBackgroundId", "homeButtonId", "experienceBannerId", "experienceBackButtonId", "experienceMemoButtonId", "experienceSaveButtonId"]) {
        const file = join(tools, `brand-smoke-${randomUUID()}.svg`);
        fixtureFiles.push(file);
        writeFileSync(file, '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="#a9d4ff"/><text x="40" y="100" font-size="48">CUSTOM FONT LAB</text></svg>');
        await page.getByTestId(`brand-file-${key}`).setInputFiles(file);
        await page.getByTestId("brand-status").filter({ hasText: "파일을 확인" }).waitFor({ state: "hidden" });
        chosenNames[key] = basename(file);
        assert.equal(await page.getByTestId(`brand-filename-${key}`).innerText(), basename(file));
        const preview = page.getByTestId(`brand-preview-image-${key}`);
        const selectedSrc = await preview.getAttribute("src");
        assert.match(selectedSrc, /^data:image\/svg\+xml;base64,/);
        await page.getByTestId(`brand-file-${key}`).setInputFiles(file); // Same filename can be selected again.
        await page.getByTestId("brand-status").filter({ hasText: "파일을 확인" }).waitFor({ state: "hidden" });
        assert.equal(await preview.getAttribute("src"), selectedSrc);
        await page.getByTestId(`brand-file-${key}`).setInputFiles({ name: "broken.svg", mimeType: "image/svg+xml", buffer: Buffer.from("not an svg") });
        await page.getByTestId(`brand-file-error-${key}`).waitFor();
        assert.equal(await page.getByTestId(`brand-filename-${key}`).innerText(), basename(file));
        assert.equal(await preview.getAttribute("src"), selectedSrc);
        rmSync(file); // Restarts must use the copy in SQLite, not the original file.
    }
    const selectedBackground = await page.getByTestId("brand-preview-image-homeBackgroundId").getAttribute("src");
    assert.equal(await page.getByAltText("첫 화면 배경 미리보기", { exact: true }).getAttribute("src"), selectedBackground);
    await page.getByRole("tab", { name: "작성 스타일", exact: true }).click();
    await page.getByRole("tab", { name: "폰트·브랜드", exact: true }).click();
    await page.getByRole("button", { name: "앱 설정 닫기", exact: true }).click();
    await enterExperience();
    await page.getByRole("button", { name: "뒤로 가기", exact: true }).click();
    await page.getByTestId("home-experience-link").waitFor();
    await page.getByRole("button", { name: "앱 설정 열기", exact: true }).click();
    await page.getByRole("tab", { name: "폰트·브랜드", exact: true }).click();
    for (const [key, name] of Object.entries(chosenNames)) assert.equal(await page.getByTestId(`brand-filename-${key}`).innerText(), name);
    assert.equal(await page.getByTestId("brand-filename-fontId").innerText(), "Pretendard-Regular.woff");
    assert.equal(await page.getByTestId("brand-preview-image-homeBackgroundId").getAttribute("src"), selectedBackground);
    assert.equal(await page.getByTestId("home-background-image").getAttribute("src"), originalBackground);
    await page.evaluate(() => window.__TAURI_INTERNALS__.invoke("plugin:window|set_size", { label: "main", value: { Logical: { width: 768, height: 600 } } }));
    await page.waitForFunction(() => window.innerWidth <= 768);
    assert.equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
    await page.getByTestId("brand-button-preview").scrollIntoViewIfNeeded();
    assert.equal(await page.getByTestId("brand-button-preview").evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
    await page.screenshot({ path: join(tools, "native-brand-buttons-768.png") });
    await page.evaluate(() => window.__TAURI_INTERNALS__.invoke("plugin:window|set_size", { label: "main", value: { Logical: { width: 1280, height: 800 } } }));
    await page.waitForFunction(() => window.innerWidth >= 1280);
    await page.getByTestId("brand-title").fill("새로운 폰트 체험");
    await page.getByTestId("brand-fontName").fill("새 폰트");
    await page.getByTestId("brand-placeholder").fill("새 폰트로 이야기를 작성해주세요.");
    await page.getByTestId("brand-previewText").fill("새로운 폰트\n우리의 이야기");
    assert.equal(await page.getByTestId("home-experience-link").getAttribute("aria-label"), "은평대조어울림체 체험하기", "Draft must not change the active brand.");
    await page.getByTestId("brand-apply").click();
    await page.getByTestId("brand-status").filter({ hasText: "적용되었습니다" }).waitFor();
    await page.getByTestId("brand-preview").scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(tools, "native-brand-settings.png") });
    assert.equal(await page.title(), "새로운 폰트 체험");
    assert.equal(await page.evaluate(() => window.__TAURI_INTERNALS__.invoke("plugin:window|title", { label: "main" })), "새로운 폰트 체험");
    await page.getByRole("button", { name: "앱 설정 닫기", exact: true }).click();
    assert.equal(await page.getByTestId("home-background-image").getAttribute("src"), selectedBackground);
    assert.equal(await page.getByTestId("home-background-image").evaluate(image => image.getBoundingClientRect().width >= innerWidth && image.getBoundingClientRect().height >= innerHeight && getComputedStyle(image).objectFit === "cover"), true);
    await enterExperience();
    assert.equal(await editor.getAttribute("data-placeholder"), "새 폰트로 이야기를 작성해주세요.");
    for (const name of ["뒤로 가기", "메모 보기", "저장하기"]) assert.match(await page.getByAltText(name, { exact: true }).getAttribute("src"), /^data:image\/svg\+xml;base64,/);
    const firstFont = await editor.evaluate(element => getComputedStyle(element).fontFamily);
    assert.match(firstFont, /Imported_/);
    await editor.fill("첫 번째 사용자 폰트");
    await page.getByRole("button", { name: "저장하기", exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="input-memo-content"]').innerText === "");
    await toggleSettingsEvent();
    await page.getByRole("tab", { name: "폰트·브랜드", exact: true }).click();
    await page.getByTestId("brand-file-fontId").setInputFiles(resolve("public/fonts/DaejoMarket-Regular.ttf"));
    await page.getByTestId("brand-status").filter({ hasText: "파일을 확인" }).waitFor({ state: "hidden" });
    await page.getByTestId("brand-apply").click();
    await page.getByTestId("brand-status").filter({ hasText: "적용되었습니다" }).waitFor();
    await page.getByRole("button", { name: "앱 설정 닫기", exact: true }).click();
    const secondFont = await editor.evaluate(element => getComputedStyle(element).fontFamily);
    assert.notEqual(firstFont, secondFont);
    await editor.fill("두 번째 사용자 폰트");
    await page.getByRole("button", { name: "저장하기", exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="input-memo-content"]').innerText === "");
    await stop();
    await launch();
    dialog = page.getByTestId("font-settings-dialog");
    editor = page.getByTestId("input-memo-content");
    assert.equal(await page.title(), "새로운 폰트 체험");
    assert.equal(await page.getByTestId("home-experience-link").getAttribute("aria-label"), "새 폰트 체험하기");
    await page.getByRole("button", { name: "앱 설정 열기", exact: true }).click();
    await page.getByRole("tab", { name: "폰트·브랜드", exact: true }).click();
    for (const [key, name] of Object.entries(chosenNames)) {
        await page.getByTestId(`brand-filename-${key}`).filter({ hasText: name }).waitFor();
        assert.equal(await page.getByTestId(`brand-filename-${key}`).innerText(), name);
    }
    await page.getByTestId("brand-filename-fontId").filter({ hasText: "DaejoMarket-Regular.ttf" }).waitFor();
    await page.getByRole("button", { name: "앱 설정 닫기", exact: true }).click();
    await enterExperience();
    assert.equal(await editor.evaluate(element => getComputedStyle(element).fontFamily), secondFont);
    for (const name of ["뒤로 가기", "메모 보기", "저장하기"]) assert.match(await page.getByAltText(name, { exact: true }).getAttribute("src"), /^data:image\/svg\+xml;base64,/);
    await page.getByRole("button", { name: "뒤로 가기", exact: true }).click();
    await page.getByTestId("home-experience-link").waitFor();
    await enterExperience();
    await page.getByAltText("메모 보기", { exact: true }).click();
    await page.locator('[data-testid^="text-memo-content-"]').first().waitFor();
    const historic = await page.locator('[data-testid^="text-memo-content-"]').evaluateAll(elements => elements.map(element => ({ text: element.innerText, font: getComputedStyle(element).fontFamily })));
    assert.equal(historic.find(memo => memo.text === "첫 번째 사용자 폰트").font, firstFont);
    assert.equal(historic.find(memo => memo.text === "두 번째 사용자 폰트").font, secondFont);
    assert.match(historic.find(memo => memo.text === "시장\n오프라인 테스트").font, /DaejoMarket/);
    await page.getByAltText("처음으로", { exact: true }).click();
    await page.getByRole("button", { name: "앱 설정 열기", exact: true }).click();
    await page.getByRole("tab", { name: "데이터 관리", exact: true }).click();
    await page.getByTestId("memo-count").filter({ hasText: "5개" }).waitFor();
    assert.equal(await page.getByTestId("memo-count").innerText(), "5개");
    await page.getByTestId("reset-memos").click();
    await page.getByRole("button", { name: "취소", exact: true }).click();
    assert.equal(await page.getByTestId("memo-count").innerText(), "5개");
    await page.getByTestId("reset-memos").click();
    await page.getByTestId("reset-confirm").click();
    await dialog.waitFor({ state: "hidden" });
    const inspect = new Database(databasePath);
    try {
        assert.equal(inspect.prepare("SELECT count(*) AS n FROM memos").get().n, 0);
        assert.equal(inspect.prepare("SELECT count(*) AS n FROM assets").get().n, 8);
        assert.equal(JSON.parse(inspect.prepare("SELECT settings FROM brand_settings").get().settings).title, "새로운 폰트 체험");
        assert.equal(JSON.parse(inspect.prepare("SELECT styles FROM app_settings").get().styles).fontSize, "16px");
    } finally { inspect.close(); }
    await enterExperience();
    await editor.fill("초기화 전 마지막 메모");
    await page.getByRole("button", { name: "저장하기", exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="input-memo-content"]').innerText === "");
    await toggleSettingsEvent();
    await page.getByRole("tab", { name: "데이터 관리", exact: true }).click();
    await page.getByTestId("reset-all").click();
    assert.equal(await page.getByTestId("reset-confirm").isDisabled(), true);
    await page.getByTestId("reset-confirm-input").fill("초기화");
    // A real SQLite failure must roll back all tables and leave the confirmation retryable.
    const blocked = new Database(databasePath);
    blocked.exec("CREATE TRIGGER smoke_block_reset BEFORE DELETE ON app_settings BEGIN SELECT RAISE(ABORT, 'smoke failure'); END");
    try {
        await page.getByTestId("reset-confirm").click();
        await page.getByText("데이터 삭제에 실패했습니다. 기존 데이터가 유지되므로 다시 시도해주세요.", { exact: true }).waitFor();
        assert.equal(blocked.prepare("SELECT count(*) AS n FROM memos").get().n, 1);
        assert.equal(blocked.prepare("SELECT count(*) AS n FROM assets").get().n, 8);
    } finally { blocked.exec("DROP TRIGGER smoke_block_reset"); blocked.close(); }
    await page.getByRole("button", { name: "취소", exact: true }).click();
    await page.getByRole("tab", { name: "작성 스타일", exact: true }).click();
    const lock = new Database(databasePath);
    lock.exec("BEGIN IMMEDIATE");
    try {
        await page.evaluate(() => { for (let i = 0; i < 20; i++) document.querySelector(`[data-testid="button-fontcolor-${i % 2 ? "초록" : "파랑"}"]`).click(); });
        await page.getByRole("tab", { name: "데이터 관리", exact: true }).click();
        await page.getByTestId("reset-all").click();
        await page.getByTestId("reset-confirm-input").fill("초기화");
        await page.getByTestId("reset-confirm").click();
        assert.equal(await page.getByRole("button", { name: "앱 설정 닫기", exact: true }).isDisabled(), true);
    } finally { lock.exec("COMMIT"); lock.close(); }
    await dialog.waitFor({ state: "hidden" });
    await page.getByTestId("home-experience-link").waitFor();
    const reset = new Database(databasePath, { readonly: true });
    try {
        assert.equal(reset.prepare("SELECT count(*) AS n FROM memos").get().n, 0);
        assert.equal(reset.prepare("SELECT count(*) AS n FROM assets").get().n, 0);
        assert.equal(JSON.parse(reset.prepare("SELECT settings FROM brand_settings").get().settings).fontId, "builtin:daejo");
        assert.equal(JSON.parse(reset.prepare("SELECT styles FROM app_settings").get().styles).fontSize, "56px");
        assert.equal(JSON.parse(reset.prepare("SELECT styles FROM app_settings").get().styles).color, "#212121");
        assert.equal(reset.prepare("SELECT count(*) AS n FROM app_settings").get().n, 1);
    } finally { reset.close(); }
    await stop(); await launch();
    dialog = page.getByTestId("font-settings-dialog"); editor = page.getByTestId("input-memo-content");
    assert.equal(await page.title(), "대조시장 폰트 체험");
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
    await page.getByRole("button", { name: "앱 설정 닫기", exact: true }).click();
    await page.clock.fastForward(19000);
    assert.match(page.url(), /\/experience\//);
    await editor.fill("계속 입력 중");
    await page.clock.fastForward(19000);
    assert.match(page.url(), /\/experience\//);
    await page.clock.fastForward(2000);
    await page.getByRole("link", { name: "은평대조어울림체 체험하기" }).waitFor();
    // Replace only this isolated run's DB with a Node-migrated import (font_id already exists).
    await stop();
    assert.equal(databasePath, join(resolve(process.env.APPDATA, identifier), "market-font-lab.sqlite"));
    for (const file of [databasePath, `${databasePath}-wal`, `${databasePath}-shm`]) rmSync(file, { force: true });
    const source = new Database(databasePath);
    source.exec(readFileSync("src-tauri/migrations/0001_memos.sql", "utf8"));
    source.exec(readFileSync("drizzle/0001_stormy_layla_miller.sql", "utf8"));
    source.prepare("INSERT INTO memos (id,content,styles,bg_color,created_at) VALUES ('imported', '이전 도구 메모', ?, '#FFFFFF', '2026-10-04')").run(JSON.stringify({ color: "#212121", fontSize: "56px", fontWeight: "normal", fontStyle: "normal", lineHeight: 1.5, letterSpacing: "0em" }));
    source.close();
    await launch();
    await enterExperience();
    await page.getByAltText("메모 보기", { exact: true }).click();
    await page.getByTestId("text-memo-content-imported").waitFor();
    assert.equal(await page.getByTestId("text-memo-content-imported").innerText(), "이전 도구 메모");
    assert.match(await page.getByTestId("text-memo-content-imported").evaluate(element => getComputedStyle(element).fontFamily), /DaejoMarket/);
    assert.deepEqual(pageErrors, []);
    assert.deepEqual(externalRequests, []);
    console.log("Native smoke passed: settings, real font/image import and preview, copied assets after original deletion/restart, historic fonts/colors, both reset modes and cancellation, rollback/retry, pending-save/reset ordering, offline routes/inactivity and importing an already-migrated Node DB. Physical keyboard hotkeys require a separate check.");
} catch (error) {
    console.error("Native smoke failure:", error);
    throw error;
} finally {
    await stop();
    for (const file of fixtureFiles) { assert.equal(resolve(file).startsWith(`${tools}\\brand-smoke-`), true); rmSync(file, { force: true }); }
    // Only remove this run's unique test directories, never production data.
    for (const [root, target] of [[process.env.APPDATA, appConfig], [process.env.LOCALAPPDATA, appLocal]]) {
        assert.equal(target, resolve(root, identifier));
        assert.ok(identifier.startsWith("com.marketfontlab.smoke-"));
        rmSync(target, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
}
