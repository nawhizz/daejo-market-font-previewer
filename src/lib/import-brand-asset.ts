import DOMPurify from "dompurify";
import { assetUrl, fontFamily, type BrandAsset } from "./branding";

const FORMATS: Record<string, string> = { ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml" };
export async function importBrandAsset(file: File, kind: BrandAsset["kind"]): Promise<{ asset: BrandAsset; face?: FontFace }> {
    const extension = file.name.split(".").pop()?.toLowerCase() || "";
    const mime = FORMATS[extension];
    const limit = (kind === "font" ? 20 : 10) * 1024 * 1024;
    if (!mime || !mime.startsWith(`${kind}/`) || !file.size || file.size > limit) throw new Error(`지원하지 않는 파일이거나 ${kind === "font" ? "20" : "10"}MB를 초과했습니다.`);
    let bytes = new Uint8Array(await file.arrayBuffer());
    if (extension === "svg") {
        const clean = DOMPurify.sanitize(new TextDecoder().decode(bytes), { USE_PROFILES: { svg: true, svgFilters: true }, FORBID_TAGS: ["foreignObject", "style", "script", "image", "a"], FORBID_ATTR: ["style"] });
        const xml = new DOMParser().parseFromString(clean, "image/svg+xml");
        if (xml.querySelector("parsererror") || xml.documentElement.localName !== "svg") throw new Error("올바른 SVG 이미지가 아닙니다.");
        xml.querySelectorAll("*").forEach(element => {
            for (const attribute of Array.from(element.attributes)) {
                if ((attribute.localName === "href" && !attribute.value.startsWith("#")) || /url\(\s*["']?(?!#)/i.test(attribute.value)) element.removeAttributeNode(attribute);
            }
        });
        bytes = new TextEncoder().encode(new XMLSerializer().serializeToString(xml.documentElement));
    }
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    const asset: BrandAsset = { id: crypto.randomUUID(), kind, name: file.name, mime, data: btoa(binary) };
    if (kind === "font") {
        const face = await new FontFace(fontFamily(asset.id), bytes.buffer as ArrayBuffer).load();
        document.fonts.add(face);
        return { asset, face };
    }
    await new Promise<void>((resolve, reject) => {
        const image = new Image(); image.onload = () => resolve(); image.onerror = () => reject(new Error("이미지 파일이 아닙니다.")); image.src = assetUrl(asset);
    }).catch(() => { throw new Error("이미지를 불러올 수 없습니다."); });
    return { asset };
}
