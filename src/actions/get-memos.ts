"use server";

import { desc } from "drizzle-orm";
import { getDatabase } from "@/lib/db";
import { memos, type Memo } from "@/lib/db/schema";

export async function getMemos(): Promise<Memo[]> {
    try {
        return getDatabase().db.select().from(memos).orderBy(desc(memos.createdAt)).all();
    } catch (error) {
        console.error("Error fetching memos:", error);
        throw new Error("Failed to fetch memos");
    }
}
