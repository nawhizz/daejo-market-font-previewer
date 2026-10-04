'use client';

import { useState, useRef, useTransition, useEffect } from "react";
import { useToast } from "@/hooks/use-toast";
import { useRouter } from "next/navigation";
import { saveMemo } from "@/lib/memos";
import Image from "next/image";
import Link from "next/link";
import { useAppSettings } from "@/components/app-settings-provider";

export default function ExperiencePage() {
    const editorRef = useRef<HTMLDivElement>(null);
    const [, setContent] = useState("");
    const { settings, status, error, retry, flush, isOpen, brand, brandImages, brandError, currentFont, busy } = useAppSettings();
    const [authorName, setAuthorName] = useState("");

    const { toast } = useToast();
    const [isPending, startTransition] = useTransition();
    const router = useRouter();

    useEffect(() => {
        if (isOpen || busy) return;
        let timeoutId: NodeJS.Timeout;

        const resetTimer = () => {
            clearTimeout(timeoutId);
            timeoutId = setTimeout(() => {
                router.push("/");
            }, 20000); // 20 seconds
        };

        // Initial timer start
        resetTimer();

        // Event listeners for user activity
        const events = [
            "mousedown",
            "mousemove",
            "keydown",
            "input",
            "scroll",
            "touchstart",
            "click",
        ];

        events.forEach((event) => {
            window.addEventListener(event, resetTimer);
        });

        return () => {
            clearTimeout(timeoutId);
            events.forEach((event) => {
                window.removeEventListener(event, resetTimer);
            });
        };
    }, [router, isOpen, busy]);

    const handleSave = () => {
        if (!settings || !brand || busy || status !== "saved") return;
        const actualContent = editorRef.current?.innerText || "";
        setContent(actualContent);

        if (!actualContent.trim()) {
            toast({
                title: "내용을 입력해주세요",
                description: "메모 내용이 비어있습니다.",
                variant: "destructive",
                duration: 3000,
            });
            return;
        }

        const memoData = {
            content: actualContent.trim(),
            styles: settings.styles,
            bgColor: settings.bgColor,
            authorName,
            fontId: brand.fontId,
        };

        startTransition(async () => {
            try { await flush(); }
            catch { toast({ title: "설정 저장을 확인해주세요", variant: "destructive" }); return; }
            const formData = new FormData();
            formData.append("content", memoData.content);
            formData.append("styles", JSON.stringify(memoData.styles));
            formData.append("bgColor", memoData.bgColor);
            formData.append("authorName", memoData.authorName);
            formData.append("fontId", memoData.fontId);

            const result = await saveMemo(formData);
            if (result.success) {
                toast({
                    title: "저장되었습니다!",
                    description: "메모가 성공적으로 저장되었습니다.",
                    duration: 1600,
                });

                // 저장 성공 후 에디터 내용 및 상태 초기화
                if (editorRef.current) {
                    editorRef.current.innerText = "";
                }
                setContent("");
                setAuthorName("");
            } else {
                toast({
                    title: "저장 실패",
                    description: result.error || "메모 저장 중 오류가 발생했습니다.",
                    variant: "destructive",
                    duration: 3000,
                });
            }
        });
    };

    if (!settings || !brand) {
        return <div className="min-h-screen flex flex-col items-center justify-center gap-4" role="status">
            <p>{error || brandError || "설정을 불러오는 중입니다."}</p>
            {status === "error" && <button onClick={() => void retry()} className="underline">설정 다시 시도</button>}
        </div>;
    }

    return (
        <div className="h-screen bg-[#FDFDFD] flex overflow-hidden">
            {/* Main Content Area */}
            <main className="flex-1 flex flex-col overflow-hidden min-h-0 relative bg-[#FDFDFD]">
                {/* Top Banner */}
                <div className="flex-shrink-0 w-full pt-4 pr-8 pb-0 pl-8">
                    <Image
                        src={brandImages.banner}
                        alt={`${brand.fontName} 배너`}
                        width={1920}
                        height={100}
                        className="w-full h-auto max-h-24 object-contain"
                        priority
                    />
                </div>

                {status !== "saved" && <div className="px-6 pt-2 text-sm" role="status">
                    {error || "설정 저장 중…"}
                    {status === "error" && <button className="ml-3 underline" onClick={() => void retry()}>설정 다시 시도</button>}
                </div>}
                {/* Editor Container */}
                <div className="flex-1 pt-4 px-4 pb-0 md:pt-6 md:px-6 md:pb-0 flex flex-col min-h-0">
                    <div
                        className="flex-1 rounded-[30px] border border-[#E9E9E9] shadow-sm transition-colors duration-200 flex flex-col p-8 md:p-12 relative"
                        style={{ backgroundColor: settings.bgColor }}
                    >
                        <div className="flex-1 relative min-h-0 w-full">
                            <div
                                ref={editorRef}
                                contentEditable={!busy}
                                suppressContentEditableWarning
                                onInput={(e) => {
                                    const textContent = e.currentTarget.innerText || "";
                                    setContent(textContent);
                                }}
                                onPaste={(e) => {
                                    e.preventDefault();
                                    const text = e.clipboardData.getData('text/plain');
                                    document.execCommand('insertText', false, text);
                                }}
                                data-placeholder={brand.placeholder}
                                className="outline-none absolute inset-0 font-display text-left whitespace-pre-wrap overflow-y-auto custom-scrollbar pr-2"
                                style={{ ...settings.styles, fontFamily: currentFont }}
                                data-testid="input-memo-content"
                            />
                        </div>

                        {/* Author Name Input */}
                        <div className="absolute bottom-8 right-0 flex items-center gap-6 bg-white/50 px-8 py-4 rounded-full backdrop-blur-sm transition-opacity hover:bg-white/80">
                            <span className="text-gray-500 text-[36px] leading-none pt-2" style={{ fontFamily: 'Pretendard' }}>From.</span>
                            <input
                                type="text"
                                value={authorName}
                                onChange={(e) => setAuthorName(e.target.value)}
                                placeholder="작성자 이름"
                                className="bg-transparent border-none text-gray-500 placeholder:text-muted-foreground/60 focus:outline-none w-[200px] text-[36px] leading-none pt-2"
                                style={{ fontFamily: 'Pretendard' }}
                                maxLength={20}
                            />
                        </div>
                    </div>
                </div>

                {/* Bottom Action Bar */}
                <div className="flex-shrink-0 p-4 md:p-6 flex justify-between items-center bg-[#FDFDFD]">
                    <div className="flex items-center gap-3">
                        {/* Back Button */}
                        <button
                            onClick={() => router.back()}
                            className="transition-transform hover:scale-105 active:scale-95"
                            aria-label="뒤로 가기"
                        >
                            <Image
                                src={brandImages.backButton}
                                alt="뒤로 가기"
                                width={48}
                                height={48}
                                className="w-12 h-12 object-contain"
                            />
                        </button>
                    </div>

                    {/* Right Buttons */}
                    <div className="flex gap-3">
                        <Link href="/saved-memos" aria-label="메모 보기">
                            <div className="transition-transform hover:scale-105 active:scale-95 cursor-pointer">
                                <Image
                                    src={brandImages.memoButton}
                                    alt="메모 보기"
                                    width={112}
                                    height={48}
                                    className="h-12 w-28 object-contain"
                                />
                            </div>
                        </Link>
                        <button
                            onClick={handleSave}
                            aria-label="저장하기"
                            disabled={isPending || busy || status !== "saved"}
                            className="transition-transform hover:scale-105 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <Image
                                src={brandImages.saveButton}
                                alt="저장하기"
                                width={112}
                                height={48}
                                className="h-12 w-28 object-contain"
                            />
                        </button>
                    </div>
                </div>
            </main>
        </div>
    );
}
