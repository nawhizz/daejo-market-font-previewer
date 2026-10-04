"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useRouter } from "next/navigation";
import { getDesktopDatabase } from "@/lib/desktop-db";
import { createSettingsService, createSettingsStore, type AppSettings, type SettingsSnapshot } from "@/lib/app-settings";
import { FontSettingsDialog } from "./font-settings-dialog";
import { createBrandService, type BrandSettings, type BrandAsset, type BrandImages, DEFAULT_BRAND, DEFAULT_BRAND_IMAGES, loadBrandImages } from "@/lib/branding";
import { runAppMutation } from "@/lib/app-operations";
import { useBrandDraft } from "@/hooks/use-brand-draft";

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
    brand: BrandSettings | null;
    brandError: string | null;
    brandImages: BrandImages;
    currentFont: string;
    loadFont: (id: string) => Promise<string>;
    loadImage: (id: string) => Promise<string>;
    reloadBrand: () => Promise<void>;
    applyBrand: (settings: BrandSettings, assets: BrandAsset[]) => Promise<void>;
    resetData: (scope: "memos" | "all") => Promise<void>;
    busy: boolean;
    brandDraft: ReturnType<typeof useBrandDraft>;
};
const SettingsContext = createContext<SettingsContextValue | null>(null);

export function AppSettingsProvider({ children }: { children: React.ReactNode }) {
    const [store] = useState(() => createSettingsStore(createSettingsService(getDesktopDatabase)));
    const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
    const [isOpen, setIsOpen] = useState(false);
    const [shortcut, setShortcut] = useState<ShortcutStatus>({ registered: false, fallbackRegistered: false, error: null });
    const [shortcutReady, setShortcutReady] = useState(false);
    const router = useRouter();
    const [brandService] = useState(() => createBrandService(getDesktopDatabase));
    const [brand, setBrand] = useState<BrandSettings | null>(null);
    const [brandError, setBrandError] = useState<string | null>(null);
    const [brandImages, setBrandImages] = useState(DEFAULT_BRAND_IMAGES);
    const [currentFont, setCurrentFont] = useState("DaejoMarket");
    const [busy, setBusy] = useState(false);
    const busyRef = useRef(false);
    const brandRevision = useRef(0);
    const reloadBrand = useCallback(async () => {
        const revision = ++brandRevision.current;
        if (!isTauri()) { setBrand(DEFAULT_BRAND); return; }
        try {
            const saved = await brandService.getSettings();
            const [font, images] = await Promise.all([
                brandService.font(saved.fontId), loadBrandImages(saved, brandService.image),
            ]);
            await Promise.all(Object.values(images).map(src => new Promise<void>((resolve, reject) => {
                const image = new Image(); image.onload = () => resolve(); image.onerror = () => reject(new Error("저장된 이미지를 불러올 수 없습니다.")); image.src = src;
            })));
            if (revision !== brandRevision.current) return;
            setBrand(saved); setCurrentFont(font); setBrandImages(images); setBrandError(null);
        } catch {
            if (revision === brandRevision.current) setBrandError("브랜드 설정이나 파일을 불러오지 못했습니다. 다시 시도하거나 데이터 관리에서 앱을 초기화해주세요.");
        }
    }, [brandService]);
    useEffect(() => { void reloadBrand(); }, [reloadBrand]);
    useEffect(() => {
        const title = brand?.title || DEFAULT_BRAND.title;
        document.title = title;
        if (isTauri()) void getCurrentWindow().setTitle(title).catch(() => setBrandError("앱 창 제목을 변경하지 못했습니다."));
    }, [brand]);
    const brandDraft = useBrandDraft({
        brand, images: brandImages, font: currentFont,
        fileInfo: brandService.fileInfo, loadFont: brandService.font, loadImage: brandService.image,
        blocked: () => busyRef.current,
        save: async (settings, assets) => {
            await exclusive(async () => {
                await invoke("save_branding", { settings, assets });
                await reloadBrand();
            });
        },
    });
    const isBrandPending = brandDraft.isPending;
    const exclusive = async (operation: () => Promise<void>) => {
        if (busyRef.current || isBrandPending()) throw new Error("다른 작업이 진행 중입니다.");
        busyRef.current = true; setBusy(true);
        try {
            // Settle the style store's own queue before entering the shared mutation queue.
            await store.flush().catch(() => undefined);
            await getDesktopDatabase();
            await runAppMutation(operation);
        } finally { busyRef.current = false; setBusy(false); }
    };
    const previousFocus = useRef<HTMLElement | null>(null);
    const toggle = useCallback(() => {
        if (busyRef.current || isBrandPending()) return;
        setIsOpen(open => {
            if (!open) previousFocus.current = document.activeElement as HTMLElement | null;
            return !open;
        });
    }, [isBrandPending]);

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
                    if (busyRef.current || isBrandPending()) { event.preventDefault(); return; }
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
                    setShortcut({ registered: false, fallbackRegistered: false, error: "단축키 초기화에 실패했습니다. 처음 화면의 앱 설정 버튼을 사용해주세요." });
                    setShortcutReady(true);
                }
            }
        };
        void initialize();
        return () => { active = false; unlisteners.forEach(unlisten => unlisten()); };
    }, [store, toggle, isBrandPending]);

    return (
        <SettingsContext.Provider value={{
            ...state, isOpen, shortcut, shortcutReady, brand, brandError, brandImages, currentFont, busy: busy || brandDraft.pending !== null, brandDraft,
            loadFont: brandService.font, loadImage: brandService.image, reloadBrand,
            applyBrand: async (settings, assets) => {
                await exclusive(async () => {
                    await invoke("save_branding", { settings, assets });
                    await reloadBrand();
                });
            },
            resetData: async scope => {
                await exclusive(async () => {
                    await invoke("reset_app_data", { scope });
                    if (scope === "all") { brandDraft.discard(); brandRevision.current++; brandService.clear(); await store.load(); await reloadBrand(); }
                    setIsOpen(false); router.push("/");
                });
            },
            openSettings: () => { previousFocus.current = document.activeElement as HTMLElement | null; setIsOpen(true); },
            closeSettings: () => { if (!busyRef.current && !isBrandPending()) { setIsOpen(false); previousFocus.current?.focus(); } },
            updateSettings: updater => { if (!busyRef.current && !isBrandPending()) store.update(updater); }, retry: store.retry, flush: store.flush,
        }}>
            {children}
            <FontSettingsDialog key={isOpen ? "open" : "closed"} />
        </SettingsContext.Provider>
    );
}

export function useAppSettings() {
    const context = useContext(SettingsContext);
    if (!context) throw new Error("AppSettingsProvider is required.");
    return context;
}
