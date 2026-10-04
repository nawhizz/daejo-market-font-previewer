"use client";

import { useEffect, useRef, useState } from "react";
import { Bold, Italic, Minus, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppSettings } from "./app-settings-provider";
import type { AppSettings } from "@/lib/app-settings";
import { BrandSettingsPanel } from "./brand-settings-panel";
import { DataManagementPanel } from "./data-management-panel";

const COLORS = [
    { name: "검정", value: "#212121" }, { name: "진한 갈색", value: "#5D4037" },
    { name: "빨강", value: "#D32F2F" }, { name: "주황", value: "#F57C00" },
    { name: "노랑", value: "#FBC02D" }, { name: "초록", value: "#388E3C" }, { name: "파랑", value: "#1976D2" },
];
const BACKGROUNDS = [
    { name: "흰색", value: "#FFFFFF" }, { name: "복숭아", value: "#FFE0B2" },
    { name: "살구", value: "#FFCCBC" }, { name: "연한 노랑", value: "#FFFDE7" },
    { name: "연한 주황", value: "#FFF3E0" }, { name: "하늘", value: "#E3F2FD" }, { name: "민트", value: "#E0F2F1" },
];

export function FontSettingsDialog() {
    const { settings, status, error, isOpen, closeSettings, updateSettings, retry, shortcut, shortcutReady, brand, currentFont, busy } = useAppSettings();
    const [tab, setTab] = useState("style");
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const element = dialog.current;
        if (isOpen && !element?.open) element?.showModal();
        else if (!isOpen && element?.open) element.close();
    }, [isOpen]);
    const changeStyle = (patch: Partial<AppSettings["styles"]>) => updateSettings(current => ({ ...current, styles: { ...current.styles, ...patch } }));
    const fontSize = settings ? parseInt(settings.styles.fontSize) : 56;

    return (
        <dialog ref={dialog} aria-labelledby="font-settings-title" aria-describedby="font-settings-description"
            onCancel={event => { event.preventDefault(); closeSettings(); }}
            className="m-auto w-[min(720px,calc(100vw-32px))] max-h-[calc(100vh-32px)] rounded-2xl border border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/40"
            data-testid="font-settings-dialog" data-shortcut-ready={shortcutReady}>
            <div className="sticky top-0 z-20 flex items-start justify-between gap-4 border-b border-border bg-card p-6">
                <div>
                    <h2 id="font-settings-title" className="text-xl font-semibold">앱 설정</h2>
                    <p id="font-settings-description" className="mt-2 text-sm text-gray-600">작성 스타일, 체험 폰트·이미지와 저장된 데이터를 관리합니다.</p>
                </div>
                <Button type="button" size="icon" variant="ghost" aria-label="앱 설정 닫기" disabled={busy} onClick={closeSettings}><X /></Button>
            </div>
            <div className="space-y-5 p-6">
                <div className="flex flex-wrap gap-2" role="tablist" aria-label="설정 종류">
                    {[{ id: "style", label: "작성 스타일" }, { id: "brand", label: "폰트·브랜드" }, { id: "data", label: "데이터 관리" }].map(item => <Button key={item.id} id={`tab-${item.id}`} role="tab" aria-selected={tab === item.id} aria-controls={`panel-${item.id}`} variant={tab === item.id ? "default" : "outline"} disabled={busy} onClick={() => setTab(item.id)}>{item.label}</Button>)}
                </div>
                {tab === "style" && <section id="panel-style" role="tabpanel" aria-labelledby="tab-style" className="space-y-5">
                <p className="text-sm text-gray-600">작성 중인 메모와 이후 작성하는 모든 메모에 적용됩니다. 변경하면 자동 저장됩니다.</p>
                <p role="status" className="text-sm" data-testid="settings-status">
                    {status === "loading" ? "설정을 불러오는 중입니다." : status === "saving" ? "설정 저장 중…" : status === "saved" ? "설정이 저장되었습니다." : error}
                </p>
                {status === "error" && <Button variant="outline" onClick={() => void retry()}>설정 다시 시도</Button>}
                {shortcut.error && <p role="alert" className="text-sm text-destructive">{shortcut.error}</p>}
                {shortcut.fallbackRegistered && <p className="text-sm text-gray-600" data-testid="shortcut-fallback-status">F2 단축키를 사용할 수 있습니다.</p>}
                <fieldset disabled={!settings || busy} className="space-y-5">
                    <div className="grid gap-5 sm:grid-cols-2">
                        {[{ label: "글자 색상", values: COLORS, prefix: "fontcolor", selected: settings?.styles.color }, { label: "배경 색상", values: BACKGROUNDS, prefix: "bgcolor", selected: settings?.bgColor }].map(group => (
                            <div key={group.prefix}>
                                <h3 className="mb-3 text-sm font-semibold">{group.label}</h3>
                                <div className="flex flex-wrap gap-2">
                                    {group.values.map(color => <button key={color.value} type="button" aria-label={`${group.label} ${color.name}`} aria-pressed={group.selected === color.value}
                                        onClick={() => group.prefix === "fontcolor" ? changeStyle({ color: color.value }) : updateSettings(current => ({ ...current, bgColor: color.value }))}
                                        title={color.name} style={{ backgroundColor: color.value }}
                                        className={`h-10 w-10 rounded-lg border border-border ${group.selected === color.value ? "ring-2 ring-primary ring-offset-2" : "hover:opacity-80"}`}
                                        data-testid={`button-${group.prefix}-${color.name}`} />)}
                                </div>
                            </div>
                        ))}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <span className="text-sm font-semibold">글자 크기</span>
                            <Button size="icon" variant="outline" aria-label="글자 크기 줄이기" disabled={!settings || fontSize <= 16} onClick={() => changeStyle({ fontSize: `${Math.max(16, fontSize - 4)}px` })} data-testid="button-decrease-fontsize"><Minus /></Button>
                            <span className="min-w-12 text-center font-semibold" data-testid="text-fontsize-value">{fontSize}px</span>
                            <Button size="icon" variant="outline" aria-label="글자 크기 늘리기" disabled={!settings || fontSize >= 72} onClick={() => changeStyle({ fontSize: `${Math.min(72, fontSize + 4)}px` })} data-testid="button-increase-fontsize"><Plus /></Button>
                        </div>
                        <div className="flex gap-2">
                            <Button variant={settings?.styles.fontWeight === "bold" ? "default" : "outline"} aria-pressed={settings?.styles.fontWeight === "bold"} onClick={() => changeStyle({ fontWeight: settings?.styles.fontWeight === "bold" ? "normal" : "bold" })} data-testid="button-toggle-bold"><Bold />굵게</Button>
                            <Button variant={settings?.styles.fontStyle === "italic" ? "default" : "outline"} aria-pressed={settings?.styles.fontStyle === "italic"} onClick={() => changeStyle({ fontStyle: settings?.styles.fontStyle === "italic" ? "normal" : "italic" })} data-testid="button-toggle-italic"><Italic />기울임</Button>
                        </div>
                    </div>
                </fieldset>
                {settings && <div className="overflow-auto rounded-xl border border-border p-6 whitespace-pre-wrap" style={{ ...settings.styles, fontFamily: currentFont, backgroundColor: settings.bgColor }} data-testid="settings-preview">{brand?.previewText || "은평대조어울림체\n우리 시장, 우리 이야기"}</div>}
                </section>}
                {tab === "brand" && <section id="panel-brand" role="tabpanel" aria-labelledby="tab-brand"><BrandSettingsPanel /></section>}
                {tab === "data" && <section id="panel-data" role="tabpanel" aria-labelledby="tab-data"><DataManagementPanel /></section>}
                <p className="text-xs text-gray-600">Ctrl+Alt+M 또는 F2로 열고 닫을 수 있습니다. 저장된 메모는 저장 당시 폰트와 색상을 유지합니다.</p>
            </div>
        </dialog>
    );
}
