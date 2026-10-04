"use client";

import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { useAppSettings } from "./app-settings-provider";
import { getDesktopDatabase } from "@/lib/desktop-db";

export function DataManagementPanel() {
    const { resetData, busy } = useAppSettings();
    const [count, setCount] = useState<number | null>(null);
    const [scope, setScope] = useState<"memos" | "all" | null>(null);
    const [confirmation, setConfirmation] = useState("");
    const [error, setError] = useState("");
    useEffect(() => {
        let active = true;
        void getDesktopDatabase().then(db => db.select<{ count: number }[]>("SELECT count(*) AS count FROM memos")).then(rows => { if (active) setCount(rows[0].count); }).catch(() => { if (active) setError("메모 수를 불러오지 못했습니다."); });
        return () => { active = false; };
    }, []);
    const reset = async () => {
        if (!scope || (scope === "all" && confirmation !== "초기화")) return;
        setError("");
        try { await resetData(scope); }
        catch { setError("데이터 삭제에 실패했습니다. 기존 데이터가 유지되므로 다시 시도해주세요."); }
    };
    return <div className="space-y-5" data-testid="data-management-panel">
        <p>저장된 메모: <strong data-testid="memo-count">{count === null ? "확인 중…" : `${count}개`}</strong></p>
        <div className="rounded-lg border border-border p-4"><h3 className="font-semibold">메모 전체 삭제</h3><p className="my-3 text-sm text-gray-600">저장된 메모만 삭제합니다. 선택한 폰트·이미지와 작성 스타일은 유지합니다.</p><Button variant="outline" disabled={busy || count === null} onClick={() => { setScope("memos"); setConfirmation(""); }} data-testid="reset-memos">메모 전체 삭제</Button></div>
        <div className="rounded-lg border border-destructive/40 p-4"><h3 className="font-semibold">앱 전체 초기화</h3><p className="my-3 text-sm text-gray-600">메모, 추가한 폰트·이미지, 사용자 설정을 삭제하고 기본 대조시장 설정으로 돌아갑니다. 별도 백업 파일은 유지합니다.</p><Button variant="destructive" disabled={busy || count === null} onClick={() => { setScope("all"); setConfirmation(""); }} data-testid="reset-all">앱 전체 초기화</Button></div>
        {scope && <section role="alertdialog" aria-modal="false" aria-labelledby="reset-confirm-title" className="space-y-3 rounded-lg border-2 border-destructive p-4" data-testid="reset-confirmation">
            <h3 id="reset-confirm-title" className="font-semibold">{scope === "memos" ? `메모 ${count}개를 모두 삭제할까요?` : "앱의 모든 사용자 데이터를 초기화할까요?"}</h3>
            <p className="text-sm text-destructive">삭제 후에는 되돌릴 수 없습니다.</p>
            {scope === "all" && <label className="block text-sm">확인하려면 <strong>초기화</strong>를 입력해주세요.<input value={confirmation} onChange={event => setConfirmation(event.target.value)} disabled={busy} className="mt-2 block w-full rounded-md border border-border p-2" data-testid="reset-confirm-input" /></label>}
            <div className="flex gap-2"><Button variant="outline" disabled={busy} onClick={() => setScope(null)}>취소</Button><Button variant="destructive" disabled={busy || (scope === "all" && confirmation !== "초기화")} onClick={() => void reset()} data-testid="reset-confirm">{busy ? "처리 중…" : "삭제 확인"}</Button></div>
        </section>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>;
}
