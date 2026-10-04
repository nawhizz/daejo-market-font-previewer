import { z } from "zod";
import { memoStylesSchema } from "./memo-schema";
import type { MemoDatabase } from "./memo-service";
import { runAppMutation } from "./app-operations";

export const appSettingsSchema = z.object({
    styles: memoStylesSchema,
    bgColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
}).strict();
export type AppSettings = z.infer<typeof appSettingsSchema>;
export const DEFAULT_APP_SETTINGS: AppSettings = {
    styles: { color: "#212121", fontSize: "56px", fontWeight: "normal", fontStyle: "normal", lineHeight: 1.5, letterSpacing: "0em" },
    bgColor: "#FFFFFF",
};

export function createSettingsService(getDatabase: () => Promise<MemoDatabase>) {
    return {
        async getSettings(): Promise<AppSettings> {
            const database = await getDatabase();
            const rows = await database.select<{ styles: string; bg_color: string }[]>(
                "SELECT styles, bg_color FROM app_settings WHERE id = 1",
            );
            if (rows.length !== 1) throw new Error("앱 설정을 찾을 수 없습니다.");
            return appSettingsSchema.parse({ styles: JSON.parse(rows[0].styles), bgColor: rows[0].bg_color });
        },
        async saveSettings(settings: AppSettings): Promise<void> {
            const data = appSettingsSchema.parse(settings);
            const database = await getDatabase();
            await runAppMutation(() => database.execute(
                "INSERT INTO app_settings (id, styles, bg_color) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET styles = excluded.styles, bg_color = excluded.bg_color",
                [JSON.stringify(data.styles), data.bgColor],
            ));
        },
    };
}

export type SettingsSnapshot = {
    settings: AppSettings | null;
    status: "loading" | "saved" | "saving" | "error";
    error: string | null;
};
const INITIAL_SNAPSHOT: SettingsSnapshot = { settings: null, status: "loading", error: null };

// Keep writes ordered across route changes. A failed old write cannot overwrite a newer success.
export function createSettingsStore(service: ReturnType<typeof createSettingsService>) {
    let snapshot = INITIAL_SNAPSHOT;
    let revision = 0;
    let loadId = 0;
    let tail = Promise.resolve();
    const listeners = new Set<() => void>();
    const publish = (value: SettingsSnapshot) => {
        snapshot = value;
        listeners.forEach(listener => listener());
    };
    const enqueue = (settings: AppSettings) => {
        const writeRevision = ++revision;
        publish({ settings, status: "saving", error: null });
        tail = tail.then(async () => {
            try {
                await service.saveSettings(settings);
                if (writeRevision === revision) publish({ settings, status: "saved", error: null });
            } catch {
                if (writeRevision === revision) publish({ settings, status: "error", error: "설정 저장에 실패했습니다. 다시 시도해주세요." });
            }
        });
    };
    const load = async () => {
        const currentLoad = ++loadId;
        publish({ settings: null, status: "loading", error: null });
        try {
            const settings = await service.getSettings();
            if (currentLoad === loadId) publish({ settings, status: "saved", error: null });
        } catch {
            if (currentLoad === loadId) publish({ settings: null, status: "error", error: "설정을 불러오지 못했습니다. 설치된 앱에서 다시 시도해주세요." });
        }
    };
    return {
        getSnapshot: () => snapshot,
        getServerSnapshot: () => INITIAL_SNAPSHOT,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        load,
        update(updater: (current: AppSettings) => AppSettings) {
            if (!snapshot.settings) throw new Error("설정을 먼저 불러와야 합니다.");
            enqueue(appSettingsSchema.parse(updater(snapshot.settings)));
        },
        async retry() {
            if (snapshot.settings) enqueue(snapshot.settings);
            else await load();
        },
        async flush() {
            let pending;
            do { pending = tail; await pending; } while (pending !== tail);
            if (snapshot.status !== "saved") throw new Error(snapshot.error || "설정을 불러오는 중입니다.");
        },
    };
}
