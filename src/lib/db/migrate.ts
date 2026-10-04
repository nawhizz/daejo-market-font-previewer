import { resolve } from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDatabase } from "./index";
import { getDatabasePath } from "./path";

export function migrateDatabase(databasePath = getDatabasePath()) {
    const connection = openDatabase(databasePath, true);
    try {
        migrate(connection.db, { migrationsFolder: resolve(process.cwd(), "drizzle") });
    } finally {
        connection.client.close();
    }
}
