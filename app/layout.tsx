import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteSearch } from "@/components/site-search";
import { PlayerProvider } from "@/components/player-provider";
import { ViewerProvider } from "@/components/viewer-provider";
import "@fontsource-variable/inter/wght.css";
import "@fontsource/barlow-condensed/latin-800-italic.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "MUSICSEULE",
  description: "为中国独立音乐，打开新的发现现场。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="musicseule min-h-full flex flex-col">
        <ViewerProvider>
          <PlayerProvider>
            <Suspense fallback={<div className="header-placeholder" />}>
              <SiteSearch />
            </Suspense>
            <div className="relative z-10 flex-1">{children}</div>
          </PlayerProvider>
        </ViewerProvider>
      </body>
    </html>
  );
}
