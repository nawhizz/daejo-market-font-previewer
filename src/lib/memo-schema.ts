import { z } from "zod";

export const memoStylesSchema = z.object({
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Invalid hex color format"),
    fontSize: z.string().regex(/^(1[6-9]|[2-6][0-9]|7[0-2])px$/, "Font size must be between 16px and 72px"),
    fontWeight: z.enum(["normal", "bold"]),
    fontStyle: z.enum(["normal", "italic"]),
    lineHeight: z.number().min(0.8).max(2.0),
    letterSpacing: z.string().regex(/^-?[0-9]*\.?[0-9]+em$/, "Letter spacing must be in em units"),
}).strict();

export const insertMemoSchema = z.object({
    content: z.string(),
    styles: memoStylesSchema,
    bgColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Invalid hex color format"),
    authorName: z.string().max(100).optional(),
    fontId: z.string().regex(/^(builtin:daejo|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/).default("builtin:daejo"),
});

export type InsertMemo = z.infer<typeof insertMemoSchema>;
export type Memo = {
    id: string;
    content: string;
    styles: z.infer<typeof memoStylesSchema>;
    bgColor: string;
    authorName: string | null;
    createdAt: string;
    fontId: string;
};
export type SavedMemoRow = {
    id: string;
    content: string;
    styles: Memo["styles"];
    bg_color: string;
    author_name: string | null;
    created_at: string;
    font_id: string;
};
export type SaveMemoResult =
    | { success: true; data: SavedMemoRow[] }
    | { success: false; error: string };
