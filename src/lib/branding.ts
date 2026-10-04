import { z } from "zod";
import type { MemoDatabase } from "./memo-service";

export const DEFAULT_FONT_ID = "builtin:daejo";
export const brandSchema = z.object({
    title: z.string().trim().min(1).max(100),
    fontName: z.string().trim().min(1).max(100),
    fontId: z.string().min(1).max(100),
    homeBackgroundId: z.string().min(1).max(100),
    homeButtonId: z.string().min(1).max(100),
    experienceBannerId: z.string().min(1).max(100),
    experienceBackButtonId: z.string().min(1).max(100),
    experienceMemoButtonId: z.string().min(1).max(100),
    experienceSaveButtonId: z.string().min(1).max(100),
    placeholder: z.string().max(200),
    previewText: z.string().min(1).max(500),
}).strict();
export type BrandSettings = z.infer<typeof brandSchema>;
export type BrandAsset = { id: string; kind: "font" | "image"; name: string; mime: string; data: string };
export type BrandFileInfo = Pick<BrandAsset, "id" | "kind" | "name" | "mime">;
export const DEFAULT_BRAND: BrandSettings = {
    title: "대조시장 폰트 체험", fontName: "은평대조어울림체", fontId: DEFAULT_FONT_ID,
    homeBackgroundId: "builtin:home-background", homeButtonId: "builtin:home-button", experienceBannerId: "builtin:experience-banner",
    experienceBackButtonId: "builtin:experience-back-button", experienceMemoButtonId: "builtin:experience-memo-button", experienceSaveButtonId: "builtin:experience-save-button",
    placeholder: "은평대조어울림체를 타이핑해보세요. . .", previewText: "은평대조어울림체\n우리 시장, 우리 이야기",
};
const BUILTIN_IMAGES: Record<string, string> = {
    "builtin:home-background": "/images/home-banner.svg",
    "builtin:home-button": "/images/home-cta.svg",
    "builtin:experience-banner": "/images/daejo-font-image.svg",
    "builtin:experience-back-button": "/images/back-button.svg",
    "builtin:experience-memo-button": "/images/memo-button.svg",
    "builtin:experience-save-button": "/images/save-button.svg",
};
export const BRAND_IMAGE_FIELDS = {
    background: "homeBackgroundId", button: "homeButtonId", banner: "experienceBannerId",
    backButton: "experienceBackButtonId", memoButton: "experienceMemoButtonId", saveButton: "experienceSaveButtonId",
} as const;
export type BrandImages = Record<keyof typeof BRAND_IMAGE_FIELDS, string>;
export type BrandFileField = "fontId" | typeof BRAND_IMAGE_FIELDS[keyof typeof BRAND_IMAGE_FIELDS];
export const BRAND_FILE_FIELDS: BrandFileField[] = ["fontId", ...Object.values(BRAND_IMAGE_FIELDS)];
export const DEFAULT_BRAND_IMAGES = Object.fromEntries(Object.entries(BRAND_IMAGE_FIELDS).map(([key, field]) => [key, BUILTIN_IMAGES[DEFAULT_BRAND[field]]])) as BrandImages;
export async function loadBrandImages(settings: BrandSettings, image: (id: string) => Promise<string>): Promise<BrandImages> {
    return Object.fromEntries(await Promise.all(Object.entries(BRAND_IMAGE_FIELDS).map(async ([key, field]) => [key, await image(settings[field])]))) as BrandImages;
}
export function fontFamily(id: string) { return id === DEFAULT_FONT_ID ? "DaejoMarket" : `Imported_${id.replace(/[^a-zA-Z0-9]/g, "")}`; }
export function assetUrl(asset: BrandAsset) { return `data:${asset.mime};base64,${asset.data}`; }
export function createBrandService(getDatabase: () => Promise<MemoDatabase>) {
    const cache = new Map<string, Promise<BrandAsset>>();
    const fonts = new Map<string, Promise<string>>();
    const loaded = new Set<FontFace>();
    let generation = 0;
    const getAsset = (id: string) => {
        let entry = cache.get(id);
        if (!entry) {
            entry = getDatabase().then(db => db.select<BrandAsset[]>("SELECT id, kind, name, mime, data FROM assets WHERE id = ?", [id])).then(rows => {
                if (rows.length !== 1) throw new Error("저장된 파일을 찾을 수 없습니다.");
                return rows[0];
            }).catch(error => { cache.delete(id); throw error; });
            cache.set(id, entry);
        }
        return entry;
    };
    return {
        async fileInfo(id: string): Promise<BrandFileInfo> {
            if (id === DEFAULT_FONT_ID) return { id, kind: "font", name: "EPDJ_FONT.ttf", mime: "font/ttf" };
            if (BUILTIN_IMAGES[id]) return { id, kind: "image", name: BUILTIN_IMAGES[id].split("/").pop()!, mime: "image/svg+xml" };
            const rows = await (await getDatabase()).select<BrandFileInfo[]>("SELECT id, kind, name, mime FROM assets WHERE id = ?", [id]);
            if (rows.length !== 1) throw new Error("저장된 파일명을 찾을 수 없습니다.");
            return rows[0];
        },
        async getSettings() {
            const rows = await (await getDatabase()).select<{ settings: string }[]>("SELECT settings FROM brand_settings WHERE id = 1");
            if (rows.length !== 1) throw new Error("브랜드 설정을 찾을 수 없습니다.");
            return brandSchema.parse(JSON.parse(rows[0].settings));
        },
        async image(id: string) {
            if (BUILTIN_IMAGES[id]) return BUILTIN_IMAGES[id];
            const asset = await getAsset(id);
            if (asset.kind !== "image") throw new Error("이미지 파일이 아닙니다.");
            return assetUrl(asset);
        },
        font(id: string): Promise<string> {
            if (id === DEFAULT_FONT_ID) return Promise.resolve(fontFamily(id));
            let entry = fonts.get(id);
            if (!entry) {
                const revision = generation;
                entry = getAsset(id).then(async asset => {
                    if (asset.kind !== "font") throw new Error("폰트 파일이 아닙니다.");
                    const face = await new FontFace(fontFamily(id), `url(${assetUrl(asset)})`).load();
                    if (revision !== generation) throw new Error("폰트 캐시가 초기화되었습니다.");
                    document.fonts.add(face); loaded.add(face);
                    return face.family;
                }).catch(error => { fonts.delete(id); throw error; });
                fonts.set(id, entry);
            }
            return entry;
        },
        clear() { generation++; loaded.forEach(face => document.fonts.delete(face)); loaded.clear(); fonts.clear(); cache.clear(); },
    };
}
