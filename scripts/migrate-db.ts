import { migrateDatabase } from "../src/lib/db/migrate";
import { getDatabasePath } from "../src/lib/db/path";

try {
    migrateDatabase();
    console.log(`SQLite migrations applied: ${getDatabasePath()}`);
} catch (error) {
    console.error("SQLite migration failed:", error);
    process.exitCode = 1;
}
