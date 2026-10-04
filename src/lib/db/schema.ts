import { index, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { z } from "zod";

// Strict validation for memo styles to prevent XSS
export const memoStylesSchema = z.object({
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Invalid hex color format"),
    fontSize: z.string().regex(/^(1[6-9]|[2-6][0-9]|7[0-2])px$/, "Font size must be between 16px and 72px"),
    fontWeight: z.enum(["normal", "bold"]),
    fontStyle: z.enum(["normal", "italic"]),
    lineHeight: z.number().min(0.8).max(2.0),
    letterSpacing: z.string().regex(/^-?[0-9]*\.?[0-9]+em$/, "Letter spacing must be in em units"),
}).strict();

export const memos = sqliteTable("memos", {
    id: text("id").primaryKey().notNull(),
    content: text("content").notNull(),
    styles: text("styles", { mode: "json" }).notNull().$type<z.infer<typeof memoStylesSchema>>(),
    bgColor: text("bg_color").notNull(),
    authorName: text("author_name"),
    createdAt: text("created_at").notNull(),
}, (table) => [index("idx_memos_created_at").on(table.createdAt)]);

export const insertMemoSchema = z.object({
    content: z.string(),
    styles: memoStylesSchema,
    bgColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Invalid hex color format"),
    authorName: z.string().max(100).optional(),
});

export type InsertMemo = z.infer<typeof insertMemoSchema>;
export type Memo = typeof memos.$inferSelect;

export type SavedMemoRow = {
    id: string;
    content: string;
    styles: Memo["styles"];
    bg_color: string;
    author_name: string | null;
    created_at: string;
};

export type SaveMemoResult =
    | { success: true; data: SavedMemoRow[] }
    | { success: false; error: string };
