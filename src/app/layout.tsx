import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppShell } from "@/features/shell/AppShell";
import { FONT_SIZE_INIT_SCRIPT } from "@/features/settings/fontSizePref";
import { DEFAULT_TITLE, rootSocialMetadata, SITE_META_DESCRIPTION, SITE_NAME, siteUrl, TITLE_TEMPLATE } from "@/features/brand/site";

// 아이콘·공유 그림은 app/icon.svg·favicon.ico·apple-icon.png·opengraph-image·twitter-image·manifest 파일이 정한다
export const metadata: Metadata = {
  metadataBase: siteUrl(),
  applicationName: SITE_NAME,
  title: { default: DEFAULT_TITLE, template: TITLE_TEMPLATE },
  description: SITE_META_DESCRIPTION,
  ...rootSocialMetadata,
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7F8FA" },
    { media: "(prefers-color-scheme: dark)", color: "#0B0F17" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // 글자 크기 스크립트가 하이드레이션 전에 data-font-size를 붙이므로 html 속성 불일치 경고만 끈다
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: FONT_SIZE_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh text-body">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
