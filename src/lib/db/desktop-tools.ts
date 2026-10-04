import { closeSync, mkdirSync, openSync, readFileSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import Database from "better-sqlite3";

export function getDesktopDatabasePath(configDirectory?: string): string {
    if (!configDirectory) {
        if (process.platform !== "win32" || !process.env.APPDATA) {
            throw new Error("Specify --app-config-dir on platforms other than Windows.");
        }
        const config = JSON.parse(readFileSync(resolve("src-tauri/tauri.conf.json"), "utf8")) as { identifier: string };
        configDirectory = join(process.env.APPDATA, config.identifier);
    }
    return resolve(configDirectory, "market-font-lab.sqlite");
}

export function assertMemoDatabase(database: Database.Database) {
    if (database.pragma("quick_check", { simple: true }) !== "ok") throw new Error("SQLite integrity check failed.");
    const columns = database.pragma("table_info(memos)") as { name: string; type: string; notnull: number; pk: number }[];
    const expected = [
        ["id", 1, 1], ["content", 1, 0], ["styles", 1, 0],
        ["bg_color", 1, 0], ["author_name", 0, 0], ["created_at", 1, 0],
    ];
    if (![expected.length, expected.length + 1].includes(columns.length) || columns.slice(0, 6).some((column, i) =>
        column.name !== expected[i][0] || column.type.toUpperCase() !== "TEXT"
        || column.notnull !== expected[i][1] || column.pk !== expected[i][2])) {
        throw new Error("Incompatible memos schema.");
    }
    if (columns[6] && (columns[6].name !== "font_id" || columns[6].type.toUpperCase() !== "TEXT" || columns[6].notnull !== 1 || columns[6].pk !== 0)) {
        throw new Error("Incompatible memos font schema.");
    }
}

// Read-only source + SQLite's backup API includes committed WAL data.
export async function backupMemoDatabase(sourcePath: string, destinationPath: string): Promise<number> {
    const source = resolve(sourcePath);
    const destination = resolve(destinationPath);
    if (source.toLowerCase() === destination.toLowerCase()) throw new Error("Source and destination must differ.");
    const database = new Database(source, { readonly: true, fileMustExist: true, timeout: 5000 });
    let reserved = false;
    try {
        assertMemoDatabase(database);
        mkdirSync(dirname(destination), { recursive: true });
        // Exclusive creation also handles a concurrent import; never overwrite a file.
        closeSync(openSync(destination, "wx"));
        reserved = true;
        await database.backup(destination);
        const snapshot = new Database(destination, { readonly: true, fileMustExist: true });
        try {
            assertMemoDatabase(snapshot);
            return (snapshot.prepare("SELECT count(*) AS count FROM memos").get() as { count: number }).count;
        } finally {
            snapshot.close();
        }
    } catch (error) {
        if (reserved) unlinkSync(destination);
        throw error;
    } finally {
        database.close();
    }
}
