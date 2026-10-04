"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getDesktopDatabase } from "@/lib/desktop-db";
import { createSettingsService, createSettingsStore, type AppSettings, type SettingsSnapshot } from "@/lib/app-settings";
import { FontSettingsDialog } from "./font-settings-dialog";

type ShortcutStatus = { registered: boolean; fallbackRegistered: boolean; error: string | null };
type SettingsContextValue = SettingsSnapshot & {
    isOpen: boolean;
    openSettings: () => void;
    closeSettings: () => void;
    updateSettings: (updater: (current: AppSettings) => AppSettings) => void;
    retry: () => Promise<void>;
    flush: () => Promise<void>;
    shortcut: ShortcutStatus;
    shortcutReady: boolean;
};
const SettingsContext = createContext<SettingsContextValue | null>(null);

export function AppSettingsProvider({ children }: { children: React.ReactNode }) {
    const [store] = useState(() => createSettingsStore(createSettingsService(getDesktopDatabase)));
    const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
    const [isOpen, setIsOpen] = useState(false);
    const [shortcut, setShortcut] = useState<ShortcutStatus>({ registered: false, fallbackRegistered: false, error: null });
    const [shortcutReady, setShortcutReady] = useState(false);
    const previousFocus = useRef<HTMLElement | null>(null);
    const toggle = useCallback(() => {
        setIsOpen(open => {
            if (!open) previousFocus.current = document.activeElement as HTMLElement | null;
            return !open;
        });
    }, []);

    useEffect(() => { void store.load(); }, [store]);
    useEffect(() => {
        if (!isTauri()) {
            const handler = (event: KeyboardEvent) => {
                const isMenuKey = event.code === "KeyM" || ((!event.code || event.code === "Unidentified") && ["m", "ㅜ"].includes(event.key.toLowerCase()));
                const isFallback = (event.code === "F2" || event.key === "F2") && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
                if (isFallback || (event.ctrlKey && event.altKey && !event.shiftKey && !event.metaKey && isMenuKey)) {
                    event.preventDefault();
                    if (!event.repeat) toggle();
                }
            };
            window.addEventListener("keydown", handler, true);
            return () => window.removeEventListener("keydown", handler, true);
        }
        let active = true;
        const unlisteners: UnlistenFn[] = [];
        const keep = (unlisten: UnlistenFn) => { if (active) unlisteners.push(unlisten); else unlisten(); };
        const initialize = async () => {
            try {
                keep(await listen("font-settings-toggle", () => { if (active) toggle(); }));
                keep(await listen<ShortcutStatus>("font-settings-shortcut-status", event => { if (active) setShortcut(event.payload); }));
                const status = await invoke<ShortcutStatus>("settings_shortcut_status");
                if (active) setShortcut(status);
                keep(await getCurrentWindow().onCloseRequested(async event => {
                    const latest = store.getSnapshot();
                    if (latest.settings && latest.status !== "saved") {
                        try { await store.flush(); }
                        catch {
                            event.preventDefault();
                            setIsOpen(true);
                        }
                    }
                }));
                if (active) setShortcutReady(true);
            } catch {
                if (active) {
                    setShortcut({ registered: false, fallbackRegistered: false, error: "단축키 초기화에 실패했습니다. 처음 화면의 폰트 설정 버튼을 사용해주세요." });
                    setShortcutReady(true);
                }
            }
        };
        void initialize();
        return () => { active = false; unlisteners.forEach(unlisten => unlisten()); };
    }, [store, toggle]);

    return (
        <SettingsContext.Provider value={{
            ...state, isOpen, shortcut, shortcutReady,
            openSettings: () => { previousFocus.current = document.activeElement as HTMLElement | null; setIsOpen(true); },
            closeSettings: () => { setIsOpen(false); previousFocus.current?.focus(); },
            updateSettings: store.update, retry: store.retry, flush: store.flush,
        }}>
            {children}
            <FontSettingsDialog />
        </SettingsContext.Provider>
    );
}

export function useAppSettings() {
    const context = useContext(SettingsContext);
    if (!context) throw new Error("AppSettingsProvider is required.");
    return context;
}
