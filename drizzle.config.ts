import { defineConfig } from "drizzle-kit";
import { getDatabasePath } from "./src/lib/db/path";

export default defineConfig({
    dialect: "sqlite",
    schema: "./src/lib/db/schema.ts",
    out: "./drizzle",
    dbCredentials: { url: getDatabasePath() },
});
