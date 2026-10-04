"use client";

import Image from "next/image";
import Link from "next/link";
import { FontSettingsButton } from "@/components/font-settings-button";
import { useAppSettings } from "@/components/app-settings-provider";

export default function Home() {
  const { brand, brandImages, brandError, reloadBrand } = useAppSettings();
  if (!brand) return <main className="relative flex min-h-screen items-center justify-center p-8"><div role="status">{brandError || "체험 설정을 불러오는 중입니다."}{brandError && <button className="ml-3 underline" onClick={() => void reloadBrand()}>다시 시도</button>}</div><FontSettingsButton /></main>;
  return (
    <main className="relative min-h-screen w-full overflow-hidden">
      <Image
        src={brandImages.background}
        data-testid="home-background-image"
        alt={`${brand.title} 배경`}
        fill
        className="object-cover"
        priority
      />
      <Link
        href="/experience"
        data-testid="home-experience-link"
        className="absolute top-[54%] left-1/2 -translate-x-1/2 z-10 w-[25vw] transition-transform hover:scale-105 active:scale-95"
        aria-label={`${brand.fontName} 체험하기`}
      >
        <Image
          src={brandImages.button}
          alt={`${brand.fontName} 체험하기`}
          width={320}
          height={85}
          className="h-auto w-full"
          priority
        />
      </Link>
      <FontSettingsButton />
    </main>
  );
}
