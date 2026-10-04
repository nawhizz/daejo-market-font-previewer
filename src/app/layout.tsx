import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppSettingsProvider } from "@/components/app-settings-provider";

export const metadata: Metadata = {
  title: "대조시장 폰트 체험",
  description: "대조시장 폰트 체험 웹페이지",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="antialiased">
        <TooltipProvider>
          <AppSettingsProvider>{children}</AppSettingsProvider>
          <Toaster />
        </TooltipProvider>
      </body>
    </html>
  );
}
