"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import Image from "next/image";
import { getMemos } from "@/lib/memos";
import type { Memo } from "@/lib/memo-schema";
import { useAppSettings } from "@/components/app-settings-provider";

export default function SavedMemos() {
    const { loadFont } = useAppSettings();
    const [fonts, setFonts] = useState<Record<string, string>>({ "builtin:daejo": "DaejoMarket" });
    const [fontErrors, setFontErrors] = useState<string[]>([]);
    const [savedMemos, setSavedMemos] = useState<Memo[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let active = true;
        getMemos().then(async memos => {
            const ids = [...new Set(memos.map(memo => memo.fontId))];
            const resolved = await Promise.allSettled(ids.map(id => loadFont(id)));
            if (active) {
                const families: Record<string, string> = {}; const failures: string[] = [];
                resolved.forEach((result, i) => { if (result.status === "fulfilled") families[ids[i]] = result.value; else failures.push(ids[i]); });
                setFonts(families); setFontErrors(failures); setSavedMemos(memos);
            }
        }).catch(() => {
            if (active) setError("메모를 불러오는 데 실패했습니다. 설치된 앱에서 다시 시도해주세요.");
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [attempt, loadFont]);

    if (loading) {
        return <div className="min-h-screen flex items-center justify-center" role="status">메모를 불러오는 중입니다.</div>;
    }

    if (error) {
        return (
            <div className="min-h-screen bg-[#F3F3F3] flex items-center justify-center">
                <div className="text-center space-y-4">
                    <p className="text-destructive text-lg font-semibold">{error}</p>
                    <Button onClick={() => { setError(null); setLoading(true); setAttempt(value => value + 1); }}>다시 시도</Button>
                    <Link href="/">
                        <Button variant="outline">홈으로 돌아가기</Button>
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-[#F3F3F3] relative">
            {/* Main Content */}
            <main className="max-w-[1600px] mx-auto px-6 md:px-12 py-12">
                {fontErrors.length > 0 && <p role="alert" className="mb-4 text-destructive">일부 저장 폰트를 불러오지 못해 기본 폰트로 표시합니다. DB 백업이나 파일 상태를 확인해주세요.</p>}
                {savedMemos.length === 0 ? (
                    <div className="text-center py-32" data-testid="container-no-memos">
                        <p className="text-muted-foreground text-lg mb-6">
                            아직 저장된 메모가 없습니다.
                        </p>
                    </div>
                ) : (
                    <div
                        className="columns-1 md:columns-2 xl:columns-3 gap-6 space-y-6"
                        data-testid="container-saved-memos"
                    >
                        {savedMemos.map((memo) => {
                            const styles = memo.styles;
                            const safeFontWeight = styles.fontWeight === "bold" ? "bold" : "normal";
                            const safeFontStyle = styles.fontStyle === "italic" ? "italic" : "normal";
                            const safeLineHeight = typeof styles.lineHeight === "number"
                                ? Math.min(Math.max(styles.lineHeight, 0.8), 2.0)
                                : 1.5;
                            const safeLetterSpacing = /^-?[0-9]*\.?[0-9]+em$/.test(styles.letterSpacing)
                                ? styles.letterSpacing
                                : "0em";

                            const CORNER_SIZE = 40;
                            const clipPathValue = `polygon(0 0, 100% 0, 100% calc(100% - ${CORNER_SIZE}px), calc(100% - ${CORNER_SIZE}px) 100%, 0 100%)`;

                            return (
                                <div key={memo.id} className="relative h-fit group transition-transform hover:-translate-y-1 duration-200 break-inside-avoid mb-6">
                                    {/* Shadow Layer */}
                                    <div
                                        className="absolute inset-0 bg-gray-300/30 blur-3xl transform translate-y-1.5 translate-x-1 rounded-none"
                                        style={{ clipPath: clipPathValue }}
                                    />

                                    <Card
                                        className="p-8 border-none rounded-none flex flex-col relative overflow-hidden"
                                        style={{
                                            backgroundColor: memo.bgColor,
                                            clipPath: clipPathValue
                                        }}
                                        data-testid={`card-memo-${memo.id}`}
                                    >
                                        <div
                                            className="font-display break-words flex-1 whitespace-pre-wrap mb-16"
                                            style={{
                                                color: styles.color,
                                                fontSize: "32px",
                                                fontFamily: fonts[memo.fontId] || "DaejoMarket",
                                                fontWeight: safeFontWeight,
                                                fontStyle: safeFontStyle,
                                                lineHeight: safeLineHeight,
                                                letterSpacing: safeLetterSpacing,
                                            }}
                                            data-testid={`text-memo-content-${memo.id}`}
                                        >
                                            {memo.content}
                                        </div>

                                        {/* Author Name */}
                                        {memo.authorName && (
                                            <div className="absolute bottom-8 left-8 text-gray-500 flex items-baseline gap-1" style={{ fontFamily: 'Pretendard' }}>
                                                <span className="text-[16px]">From.</span>
                                                <span className="text-[16px]">{memo.authorName}</span>
                                            </div>
                                        )}
                                    </Card>

                                    {/* Folded corner effect */}
                                    <div
                                        className="absolute bottom-0 right-0 z-10 pointer-events-none"
                                        style={{
                                            width: `${CORNER_SIZE}px`,
                                            height: `${CORNER_SIZE}px`,
                                            background: `linear-gradient(to bottom right, ${memo.bgColor} 0%, ${memo.bgColor} 48%, transparent 50%)`,
                                            filter: 'drop-shadow(-2px -2px 2px rgba(126, 126, 126, 0.2))'
                                        }}
                                    />
                                </div>
                            );
                        })}
                    </div>
                )}
            </main>

            {/* Fixed Floating Button */}
            <Link
                href="/"
                className="fixed bottom-8 right-8 z-50 transition-transform hover:scale-105 active:scale-95"
            >
                <Image
                    src="/images/first-button.svg"
                    alt="처음으로"
                    width={100}
                    height={100}
                    className="w-auto h-12 md:h-14 object-contain drop-shadow-md"
                />
            </Link>
        </div>
    );
}
