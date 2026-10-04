import { resolve } from "node:path";
import { backupMemoDatabase, getDesktopDatabasePath } from "../src/lib/db/desktop-tools";

async function main() {
    const args = process.argv.slice(2);
    if (!args[0] || (args.length !== 1 && (args.length !== 3 || args[1] !== "--app-config-dir"))) {
        throw new Error("Usage: npm run db:backup-desktop -- <new-output.sqlite> [--app-config-dir <directory>]");
    }
    const destination = resolve(args[0]);
    const count = await backupMemoDatabase(getDesktopDatabasePath(args[2]), destination);
    console.log(`Backed up ${count} memos to ${destination}.`);
}

main().catch(error => {
    console.error("Desktop database backup failed:", error);
    process.exitCode = 1;
});
