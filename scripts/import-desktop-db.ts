import { backupMemoDatabase, getDesktopDatabasePath } from "../src/lib/db/desktop-tools";
import { getDatabasePath } from "../src/lib/db/path";

async function main() {
    const args = process.argv.slice(2);
    if (args.length !== 0 && (args.length !== 2 || args[0] !== "--app-config-dir")) {
        throw new Error("Usage: npm run db:import-desktop -- [--app-config-dir <directory>]");
    }
    const destination = getDesktopDatabasePath(args[1]);
    const count = await backupMemoDatabase(getDatabasePath(), destination);
    console.log(`Imported ${count} memos into ${destination}. Original database preserved.`);
}

main().catch(error => {
    console.error("Desktop database import failed:", error);
    process.exitCode = 1;
});
