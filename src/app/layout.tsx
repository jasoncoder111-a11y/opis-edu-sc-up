import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppShell } from "@/features/shell/AppShell";

export const metadata: Metadata = {
  title: "OPIS-EDU",
  description: "원전 사건 보고서로 배우는 안전문화 시뮬레이션",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7F8FA" },
    { media: "(prefers-color-scheme: dark)", color: "#0B0F17" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <body className="min-h-dvh text-body">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
