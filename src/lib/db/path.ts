import { resolve } from "node:path";

// Both Next.js and the CLI commands run from the repository root.
export function getDatabasePath() {
    return resolve(process.cwd(), process.env.SQLITE_DB_PATH?.trim() || "./data/market-font-lab.sqlite");
}
