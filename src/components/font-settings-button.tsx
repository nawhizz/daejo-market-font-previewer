"use client";

import { Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppSettings } from "./app-settings-provider";

export function FontSettingsButton() {
    const { isOpen, openSettings } = useAppSettings();
    return <Button type="button" variant="outline" className="absolute bottom-6 right-6 z-10 h-12 bg-white/90 px-4"
        onClick={openSettings} aria-label="폰트 설정 열기" aria-expanded={isOpen} aria-keyshortcuts="Control+Alt+M F2"
        title="앱 공통 작성 설정 (Ctrl+Alt+M 또는 F2)" data-testid="button-toggle-settings"><Settings />폰트 설정</Button>;
}
