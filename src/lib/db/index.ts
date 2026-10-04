import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { getDatabasePath } from "./path";
import * as schema from "./schema";

export function openDatabase(databasePath: string, create = false) {
    if (create) {
        mkdirSync(dirname(databasePath), { recursive: true });
    } else if (!existsSync(databasePath)) {
        throw new Error("SQLite database is missing. Run npm run db:migrate before starting the app.");
    }
    const client = new Database(databasePath, { fileMustExist: !create, timeout: 5000 });
    try {
        client.pragma("journal_mode = WAL");
        client.pragma("synchronous = FULL");
        return { client, db: drizzle(client, { schema }) };
    } catch (error) {
        client.close();
        throw error;
    }
}

type DatabaseConnection = ReturnType<typeof openDatabase>;
const databaseGlobal = globalThis as typeof globalThis & {
    marketFontDatabases?: Map<string, DatabaseConnection>;
};

export function getDatabase() {
    const databasePath = getDatabasePath();
    const connections = databaseGlobal.marketFontDatabases ??= new Map();
    const existing = connections.get(databasePath);
    if (existing?.client.open) return existing;
    const connection = openDatabase(databasePath);
    try {
        const table = connection.client.prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'memos'"
        ).get();
        if (!table) throw new Error("SQLite database is not initialized. Run npm run db:migrate.");
        connections.set(databasePath, connection);
        return connection;
    } catch (error) {
        connection.client.close();
        throw error;
    }
}

export function closeDatabase(databasePath = getDatabasePath()) {
    const connection = databaseGlobal.marketFontDatabases?.get(databasePath);
    if (connection?.client.open) connection.client.close();
    databaseGlobal.marketFontDatabases?.delete(databasePath);
}
