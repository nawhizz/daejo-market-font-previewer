"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { assetUrl, BRAND_FILE_FIELDS, BRAND_IMAGE_FIELDS, brandSchema, DEFAULT_BRAND, type BrandAsset, type BrandFileField, type BrandFileInfo, type BrandImages, type BrandSettings } from "@/lib/branding";
import { importBrandAsset } from "@/lib/import-brand-asset";

type Session = { settings: BrandSettings; assets: BrandAsset[]; images: BrandImages; font: string };
type Dependencies = {
    brand: BrandSettings | null; images: BrandImages; font: string;
    fileInfo: (id: string) => Promise<BrandFileInfo>;
    loadImage: (id: string) => Promise<string>; loadFont: (id: string) => Promise<string>;
    save: (settings: BrandSettings, assets: BrandAsset[]) => Promise<void>;
    blocked: () => boolean;
};

export function useBrandDraft({ brand, images, font, fileInfo, loadImage, loadFont, save, blocked }: Dependencies) {
    const [session, setSession] = useState<Session | null>(null);
    const [names, setNames] = useState<Record<string, string>>({});
    const [errors, setErrors] = useState<Partial<Record<BrandFileField, string>>>({});
    const [pending, setPending] = useState<BrandFileField | null>(null);
    const [message, setMessage] = useState("");
    const sessionRef = useRef<Session | null>(null);
    const baseline = useRef({ brand, images, font });
    baseline.current = { brand, images, font };
    const pendingRef = useRef(false);
    const mounted = useRef(true);
    const faces = useRef(new Map<string, FontFace>());
    const current = session || { settings: brand || DEFAULT_BRAND, images, font, assets: [] };
    const selectionIds = BRAND_FILE_FIELDS.map(key => current.settings[key]).join("|");
    const isPending = useCallback(() => pendingRef.current, []);
    const releaseFaces = useCallback(() => { faces.current.forEach(face => document.fonts.delete(face)); faces.current.clear(); }, []);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; releaseFaces(); };
    }, [releaseFaces]);
    useEffect(() => {
        let active = true;
        for (const id of selectionIds.split("|")) {
            if (sessionRef.current?.assets.some(asset => asset.id === id)) continue;
            void fileInfo(id).then(info => { if (active) setNames(previous => ({ ...previous, [id]: info.name })); })
                .catch(() => { if (active) setNames(previous => ({ ...previous, [id]: "파일명을 불러오지 못했습니다." })); });
        }
        return () => { active = false; };
    }, [selectionIds, fileInfo]);
    const getSession = (): Session => sessionRef.current || {
        settings: baseline.current.brand || DEFAULT_BRAND, images: baseline.current.images, font: baseline.current.font, assets: [],
    };
    const commit = (next: Session) => {
        const references = BRAND_FILE_FIELDS.map(key => next.settings[key]);
        next.assets = next.assets.filter(asset => references.includes(asset.id));
        for (const [id, face] of faces.current) if (!references.includes(id)) { document.fonts.delete(face); faces.current.delete(id); }
        sessionRef.current = next; setSession(next);
    };
    const change = (patch: Partial<BrandSettings>) => {
        if (blocked() || pendingRef.current) return;
        const previous = getSession(); commit({ ...previous, settings: { ...previous.settings, ...patch } }); setMessage("");
    };
    const choose = async (field: BrandFileField, file?: File) => {
        if (!file || blocked() || pendingRef.current) return;
        pendingRef.current = true; setPending(field); setMessage("");
        setErrors(previous => ({ ...previous, [field]: undefined }));
        try {
            const result = await importBrandAsset(file, field === "fontId" ? "font" : "image");
            if (!mounted.current) { if (result.face) document.fonts.delete(result.face); return; }
            if (result.face) faces.current.set(result.asset.id, result.face);
            const previous = getSession();
            const next = { ...previous, settings: { ...previous.settings, [field]: result.asset.id }, assets: [...previous.assets, result.asset] };
            if (field === "fontId") next.font = result.face!.family;
            else {
                const imageKey = (Object.keys(BRAND_IMAGE_FIELDS) as (keyof BrandImages)[]).find(key => BRAND_IMAGE_FIELDS[key] === field)!;
                next.images = { ...previous.images, [imageKey]: assetUrl(result.asset) };
            }
            commit(next); setNames(previous => ({ ...previous, [result.asset.id]: result.asset.name }));
        } catch (error) {
            if (mounted.current) setErrors(previous => ({ ...previous, [field]: error instanceof Error ? error.message : "파일을 읽지 못했습니다." }));
        } finally { pendingRef.current = false; if (mounted.current) setPending(null); }
    };
    const useDefault = async (field: BrandFileField) => {
        if (blocked() || pendingRef.current) return;
        pendingRef.current = true; setPending(field);
        try {
            const id = DEFAULT_BRAND[field];
            const value = await (field === "fontId" ? loadFont(id) : loadImage(id));
            const previous = getSession();
            const next = { ...previous, settings: { ...previous.settings, [field]: id } };
            if (field === "fontId") next.font = value;
            else {
                const imageKey = (Object.keys(BRAND_IMAGE_FIELDS) as (keyof BrandImages)[]).find(key => BRAND_IMAGE_FIELDS[key] === field)!;
                next.images = { ...previous.images, [imageKey]: value };
            }
            commit(next); setErrors(previous => ({ ...previous, [field]: undefined })); setMessage("");
        } catch { setErrors(previous => ({ ...previous, [field]: "기본 파일을 불러오지 못했습니다." })); }
        finally { pendingRef.current = false; setPending(null); }
    };
    const discard = () => { releaseFaces(); sessionRef.current = null; setSession(null); setErrors({}); setMessage(""); };
    const apply = async () => {
        if (blocked() || pendingRef.current) return;
        setMessage("");
        try {
            const selected = getSession();
            await save(brandSchema.parse(selected.settings), selected.assets);
            discard(); setMessage("폰트·브랜드 설정이 적용되었습니다.");
        } catch { setMessage("설정을 적용하지 못했습니다. 입력값과 파일을 확인하고 다시 시도해주세요."); }
    };
    return {
        settings: current.settings, images: current.images, font: current.font, names, errors, pending, message,
        dirty: Object.keys(current.settings).some(key => current.settings[key as keyof BrandSettings] !== (brand || DEFAULT_BRAND)[key as keyof BrandSettings]),
        change, choose, useDefault, apply, isPending, discard,
        cancel: () => { if (!blocked() && !pendingRef.current) discard(); },
    };
}
