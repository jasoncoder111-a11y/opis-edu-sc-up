import type { MetadataRoute } from "next";
import { BRAND } from "@/features/brand/colors";
import { SITE_DESCRIPTION, SITE_NAME, SITE_SUBTITLE } from "@/features/brand/site";

/** 웹 앱 매니페스트: 홈 화면 설치용 이름·아이콘·색. 오프라인 저장은 public/sw.js (T3.12) */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${SITE_NAME} — ${SITE_SUBTITLE}`,
    short_name: SITE_NAME,
    description: SITE_DESCRIPTION,
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: BRAND.bg,
    theme_color: BRAND.bg,
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
