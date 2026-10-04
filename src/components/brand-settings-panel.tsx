"use client";

/* eslint-disable @next/next/no-img-element -- Validated local images have no image optimization endpoint. */
import { useRef } from "react";
import { Button } from "./ui/button";
import { useAppSettings } from "./app-settings-provider";
import { BRAND_IMAGE_FIELDS, type BrandImages } from "@/lib/branding";

const FILE_FIELDS = [
    { key: "fontId", label: "체험 폰트", chooseLabel: "폰트 파일 선택", kind: "font", accept: ".ttf,.otf,.woff,.woff2", description: "지원 형식: TTF, OTF, WOFF, WOFF2 · 최대 20MB" },
    { key: "homeBackgroundId", label: "첫 화면 전체 배경", chooseLabel: "배경 파일 선택", kind: "image", accept: ".png,.jpg,.jpeg,.webp,.svg", description: "권장 크기: 1728 × 1117px. 화면 전체를 채우는 이미지입니다. 가장자리가 잘릴 수 있으므로 중요한 내용은 중앙에 배치해주세요." },
    { key: "homeButtonId", label: "체험 시작 버튼 이미지", chooseLabel: "시작 버튼 파일 선택", kind: "image", accept: ".png,.jpg,.jpeg,.webp,.svg", description: "권장 크기: 447 × 94px. 배경 위에 작게 배치되는 클릭 버튼입니다. 전체 배경 이미지는 위의 배경 항목에서 선택해주세요." },
    { key: "experienceBannerId", label: "작성 화면 배너", chooseLabel: "배너 파일 선택", kind: "image", accept: ".png,.jpg,.jpeg,.webp,.svg", description: "권장 크기: 1670 × 70px. 긴 가로형 이미지로 준비해주세요. 원본 비율을 유지해 표시합니다." },
    { key: "experienceBackButtonId", label: "작성 화면 뒤로 가기 화살표", chooseLabel: "화살표 파일 선택", kind: "image", accept: ".png,.jpg,.jpeg,.webp,.svg", description: "권장 크기: 52 × 50px. 48 × 48px 영역에 원본 비율을 유지해 표시합니다." },
    { key: "experienceMemoButtonId", label: "작성 화면 메모 보기 버튼", chooseLabel: "메모 보기 버튼 파일 선택", kind: "image", accept: ".png,.jpg,.jpeg,.webp,.svg", description: "권장 크기: 172 × 74px. 112 × 48px 영역에 원본 비율을 유지해 표시합니다." },
    { key: "experienceSaveButtonId", label: "작성 화면 저장하기 버튼", chooseLabel: "저장하기 버튼 파일 선택", kind: "image", accept: ".png,.jpg,.jpeg,.webp,.svg", description: "권장 크기: 172 × 74px. 112 × 48px 영역에 원본 비율을 유지해 표시합니다." },
] as const;

function BrandFilePicker({ field }: { field: typeof FILE_FIELDS[number] }) {
    const { brand, brandDraft: draft, busy } = useAppSettings();
    const input = useRef<HTMLInputElement>(null);
    const id = draft.settings[field.key];
    const imageKey = (Object.keys(BRAND_IMAGE_FIELDS) as (keyof BrandImages)[]).find(key => BRAND_IMAGE_FIELDS[key] === field.key);
    const prefix = `brand-file-${field.key}`;
    return <div className="rounded-lg border border-border p-3" data-testid={`brand-field-${field.key}`}>
        <label htmlFor={prefix} className="block text-sm font-semibold">{field.label}</label>
        <p id={`${prefix}-description`} className="mt-1 text-xs leading-relaxed text-gray-600">
            {field.description}
            {field.kind === "image" && <><br />지원 형식: PNG, JPG/JPEG, WebP, SVG · 최대 10MB<br />SVG 권장: 확대해도 선명하며, 버튼 이미지는 투명 배경을 권장합니다.</>}
        </p>
        <input ref={input} id={prefix} type="file" accept={field.accept} disabled={busy || !brand} tabIndex={-1}
            aria-describedby={`${prefix}-description ${prefix}-name`} className="sr-only" data-testid={prefix}
            onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; void draft.choose(field.key, file); }} />
        <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="outline" disabled={busy || !brand} aria-controls={prefix} aria-describedby={`${prefix}-description ${prefix}-name`} onClick={() => input.current?.click()}>{field.chooseLabel}</Button>
            <span id={`${prefix}-name`} className="min-w-0 flex-1 break-all text-sm" data-testid={`brand-filename-${field.key}`}>
                {id.startsWith("builtin:") && "기본 제공 파일: "}{draft.names[id] || "파일명을 불러오는 중…"}
            </span>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600">
            <span data-testid={`brand-file-status-${field.key}`}>{draft.pending === field.key ? "파일 확인 중…" : brand?.[field.key] === id ? "적용됨" : "미적용"}</span>
            <Button size="sm" variant="outline" disabled={busy || !brand} onClick={() => void draft.useDefault(field.key)}>기본 파일 사용</Button>
        </div>
        {draft.errors[field.key] && <p role="alert" className="mt-2 text-sm text-destructive" data-testid={`brand-file-error-${field.key}`}>{draft.errors[field.key]}</p>}
        {imageKey && <div className="mt-3 rounded-md border border-border bg-white p-2">
            <p className="mb-2 text-xs text-gray-600">{field.label} 미리보기</p>
            <img src={draft.images[imageKey]} alt={`${field.label} 개별 미리보기`} className="h-28 w-full object-contain" data-testid={`brand-preview-image-${field.key}`} />
        </div>}
        {field.kind === "font" && <p className="mt-3 break-words text-2xl" style={{ fontFamily: draft.font }} data-testid="brand-preview-font">{draft.settings.previewText}</p>}
    </div>;
}

export function BrandSettingsPanel() {
    const { brand, brandDraft, brandError, reloadBrand, busy } = useAppSettings();
    const { settings: draft, images, font, dirty, message } = brandDraft;
    return <div className="space-y-5" data-testid="brand-settings-panel">
        <p className="text-sm text-gray-600">파일 선택 후 각 항목의 미리보기가 바로 바뀝니다. 실제 화면과 DB는 적용 버튼을 누르면 변경됩니다. 미적용 선택은 설정 창을 닫아도 앱 실행 중에는 유지됩니다.</p>
        <p className="text-xs leading-relaxed text-gray-600">이미지 크기는 기본 제공 파일을 기준으로 한 권장값이며, 다른 크기도 사용할 수 있습니다. SVG는 확대해도 선명한 벡터 형식이므로 픽셀 크기보다 가로·세로 비율을 맞춰주세요.</p>
        {brandError && <div role="alert" className="text-sm text-destructive">{brandError}<Button variant="outline" onClick={() => void reloadBrand()}>브랜드 다시 불러오기</Button></div>}
        <fieldset disabled={busy || !brand} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
                {([{ key: "title", label: "체험 이름", max: 100 }, { key: "fontName", label: "폰트 이름", max: 100 }, { key: "placeholder", label: "작성 안내 문구", max: 200 }] as const).map(field =>
                    <label key={field.key} className="block text-sm font-semibold">{field.label}<input value={draft[field.key]} maxLength={field.max} onChange={event => brandDraft.change({ [field.key]: event.target.value })} className="mt-2 w-full rounded-md border border-border bg-white p-2 font-normal" data-testid={`brand-${field.key}`} /></label>)}
                <label className="block text-sm font-semibold">미리보기 문구<textarea value={draft.previewText} maxLength={500} onChange={event => brandDraft.change({ previewText: event.target.value })} className="mt-2 w-full rounded-md border border-border bg-white p-2 font-normal" data-testid="brand-previewText" /></label>
            </div>
            {FILE_FIELDS.map(field => <BrandFilePicker key={field.key} field={field} />)}
        </fieldset>
        <div className="rounded-xl border border-border p-4" data-testid="brand-preview">
            <p className="mb-2 text-sm font-semibold">전체 첫 화면 미리보기: {draft.title} · {draft.fontName}</p>
            <p className="mb-3 text-xs text-gray-600">배경은 전체 화면을 채우고, 체험 시작 버튼은 배경 위 중앙에 배치됩니다.</p>
            <div className="relative aspect-[1728/1117] overflow-hidden rounded-lg"><img src={images.background} alt="첫 화면 배경 미리보기" className="absolute inset-0 h-full w-full object-cover" /><img src={images.button} alt="체험 시작 버튼 미리보기" className="absolute left-1/2 top-[54%] w-1/4 -translate-x-1/2" /></div>
            <img src={images.banner} alt="작성 화면 배너 미리보기" className="mt-3 max-h-24 w-full object-contain" />
            <p className="mt-4 whitespace-pre-wrap break-words text-3xl" style={{ fontFamily: font }}>{draft.previewText}</p>
            <div className="mt-4 flex items-center justify-between gap-3" aria-label="작성 화면 버튼 미리보기" data-testid="brand-button-preview">
                <img src={images.backButton} alt="뒤로 가기 화살표 미리보기" className="h-12 w-12 shrink-0 object-contain" />
                <div className="flex gap-3"><img src={images.memoButton} alt="메모 보기 버튼 미리보기" className="h-12 w-28 object-contain" /><img src={images.saveButton} alt="저장하기 버튼 미리보기" className="h-12 w-28 object-contain" /></div>
            </div>
        </div>
        <p className="text-sm" data-testid="brand-draft-status">{dirty ? "미적용 변경이 있습니다. 적용 전에는 실제 화면과 DB가 바뀌지 않습니다." : "적용된 설정입니다."}</p>
        <p role="status" className="text-sm" data-testid="brand-status">{brandDraft.pending ? "파일을 확인하고 있습니다…" : busy ? "설정을 적용하고 있습니다…" : message}</p>
        <div className="flex flex-wrap gap-2"><Button disabled={busy || !brand || !dirty} onClick={() => void brandDraft.apply()} data-testid="brand-apply">미리보기 설정 적용</Button><Button variant="outline" disabled={busy || !dirty} onClick={brandDraft.cancel} data-testid="brand-cancel">변경 취소</Button></div>
    </div>;
}
