import { ZodError } from "zod";
import { insertMemoSchema, memoStylesSchema, type Memo, type SaveMemoResult, type SavedMemoRow } from "./memo-schema";

// The same parameterized statements run in Tauri and real SQLite integration tests.
export interface MemoDatabase {
    execute(query: string, values?: unknown[]): Promise<unknown>;
    select<T>(query: string, values?: unknown[]): Promise<T>;
}

type RawMemo = Omit<SavedMemoRow, "styles"> & { styles: string };

export function createMemoService(getDatabase: () => Promise<MemoDatabase>, sanitize: (text: string) => string) {
    return {
        async saveMemo(formData: FormData): Promise<SaveMemoResult> {
            try {
                const styles = formData.get("styles");
                if (typeof styles !== "string") {
                    return { success: false, error: "Invalid memo data: styles must be JSON" };
                }
                const data = insertMemoSchema.parse({
                    content: formData.get("content"),
                    styles: JSON.parse(styles),
                    bgColor: formData.get("bgColor"),
                    authorName: formData.get("authorName") || "",
                });
                const row: SavedMemoRow = {
                    id: crypto.randomUUID(), content: sanitize(data.content), styles: data.styles,
                    bg_color: data.bgColor, author_name: data.authorName || null,
                    created_at: new Date().toISOString(),
                };
                const database = await getDatabase();
                await database.execute(
                    "INSERT INTO memos (id, content, styles, bg_color, author_name, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                    [row.id, row.content, JSON.stringify(row.styles), row.bg_color, row.author_name, row.created_at],
                );
                return { success: true, data: [row] };
            } catch (error) {
                console.error("Error saving memo:", error);
                if (error instanceof ZodError) {
                    return { success: false, error: "Invalid memo data: " + error.issues.map(issue => issue.message).join(", ") };
                }
                if (error instanceof SyntaxError) {
                    return { success: false, error: "Invalid memo data: styles must be valid JSON" };
                }
                return { success: false, error: "Failed to save memo" };
            }
        },
        async getMemos(): Promise<Memo[]> {
            try {
                const database = await getDatabase();
                const rows = await database.select<RawMemo[]>("SELECT id, content, styles, bg_color, author_name, created_at FROM memos ORDER BY created_at DESC, id DESC");
                return rows.map(row => ({
                    id: row.id, content: row.content, styles: memoStylesSchema.parse(JSON.parse(row.styles)),
                    bgColor: row.bg_color, authorName: row.author_name, createdAt: row.created_at,
                }));
            } catch (error) {
                console.error("Error fetching memos:", error);
                throw new Error("Failed to fetch memos");
            }
        },
    };
}
