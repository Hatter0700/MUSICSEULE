import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteSearch } from "@/components/site-search";
import "./globals.css";

export const metadata: Metadata = {
  title: "MUSICSEULE",
  description: "MUSICSEULE is a minimalist music marketplace for discovery, publishing, and listening.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <Suspense fallback={null}>
          <SiteSearch />
        </Suspense>
        <div className="relative z-10 flex-1">{children}</div>
      </body>
    </html>
  );
}
