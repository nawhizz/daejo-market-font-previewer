import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { run } from "@tauri-apps/cli";

// Prefer a normal system toolchain. Also support workspace-local build tools.
const cargoHome = resolve(".tools/cargo");
if (existsSync(resolve(cargoHome, "bin/cargo.exe"))) {
    process.env.CARGO_HOME = cargoHome;
    process.env.RUSTUP_HOME = resolve(".tools/rustup");
    process.env.PATH = `${resolve(cargoHome, "bin")};${process.env.PATH}`;
}
const setup = resolve(".tools/msvc/setup_x64.bat");
if (process.platform === "win32" && existsSync(setup)) {
    const result = spawnSync("cmd.exe", ["/d", "/s", "/c", `call "${setup}" && set`], { encoding: "utf8", windowsVerbatimArguments: true });
    if (result.status !== 0) throw new Error(result.stderr || "Could not initialize C++ build tools.");
    for (const line of result.stdout.split(/\r?\n/)) {
        const match = line.match(/^([^=]+)=(.*)$/);
        if (match) process.env[match[1]] = match[2];
    }
}

const args = process.argv.slice(2);
if (args[0] === "test") {
    const result = spawnSync("cargo", ["test", "--locked", "--manifest-path", "src-tauri/Cargo.toml", ...args.slice(1)], { stdio: "inherit" });
    if (result.error) console.error(result.error.message);
    process.exitCode = result.status ?? 1;
} else {
    await run(args);
}
