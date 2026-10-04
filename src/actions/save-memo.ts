"use server";

import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import { getDatabase } from "@/lib/db";
import { insertMemoSchema, memos, type SaveMemoResult } from "@/lib/db/schema";
import sanitizeHtml from "sanitize-html";

export async function saveMemo(formData: FormData): Promise<SaveMemoResult> {
    try {
        const styles = formData.get("styles");
        if (typeof styles !== "string") {
            return { success: false, error: "Invalid memo data: styles must be JSON" };
        }
        const rawData = {
            content: formData.get("content"),
            styles: JSON.parse(styles),
            bgColor: formData.get("bgColor"),
            authorName: formData.get("authorName") || "",
        };

        // Validate with Zod
        const validatedData = insertMemoSchema.parse(rawData);

        // Sanitize content
        const sanitizedContent = sanitizeHtml(validatedData.content, {
            allowedTags: [],
            allowedAttributes: {},
        });

        const memo = getDatabase().db.insert(memos).values({
            id: randomUUID(),
            content: sanitizedContent,
            styles: validatedData.styles,
            bgColor: validatedData.bgColor,
            authorName: validatedData.authorName || null,
            createdAt: new Date().toISOString(),
        }).returning().get();

        return {
            success: true,
            data: [{
                id: memo.id,
                content: memo.content,
                styles: memo.styles,
                bg_color: memo.bgColor,
                author_name: memo.authorName,
                created_at: memo.createdAt,
            }],
        };
    } catch (error: unknown) {
        console.error("Error saving memo:", error);

        if (error instanceof ZodError) {
            return {
                success: false,
                error: "Invalid memo data: " + error.issues.map(issue => issue.message).join(", ")
            };
        }

        if (error instanceof SyntaxError) {
            return { success: false, error: "Invalid memo data: styles must be valid JSON" };
        }
        return { success: false, error: "Failed to save memo" };
    }
}
