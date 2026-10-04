import { existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { getDatabase } from "../src/lib/db";
import { getDatabasePath } from "../src/lib/db/path";

async function backupDatabase() {
    const output = process.argv[2];
    if (!output || process.argv.length !== 3) {
        throw new Error("Usage: npm run db:backup -- <output.sqlite>");
    }
    const destination = resolve(output);
    if (destination === getDatabasePath() || existsSync(destination)) {
        throw new Error("Backup destination must be a new file different from the database.");
    }
    mkdirSync(dirname(destination), { recursive: true });
    const { client } = getDatabase();
    try {
        await client.backup(destination);
        console.log(`SQLite backup created: ${destination}`);
    } finally {
        client.close();
    }
}

backupDatabase().catch(error => {
    console.error("SQLite backup failed:", error);
    process.exitCode = 1;
});
