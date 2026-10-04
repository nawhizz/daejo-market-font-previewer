import { index, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Memo } from "../memo-schema";

// Only the Node.js migration/backup tools use Drizzle; browser types live separately.
export * from "../memo-schema";

export const memos = sqliteTable("memos", {
    id: text("id").primaryKey().notNull(),
    content: text("content").notNull(),
    styles: text("styles", { mode: "json" }).notNull().$type<Memo["styles"]>(),
    bgColor: text("bg_color").notNull(),
    authorName: text("author_name"),
    createdAt: text("created_at").notNull(),
    fontId: text("font_id").notNull().default("builtin:daejo"),
}, (table) => [index("idx_memos_created_at").on(table.createdAt)]);
