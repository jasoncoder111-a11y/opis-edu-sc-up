import { ImageResponse } from "next/og";
import { ogFonts, SiteOgImage } from "@/features/brand/og";

// 사이트 기본 공유 그림 (12_브랜딩_로고_OG계획 4절). 사건 상세 말고는 모두 이 그림을 쓴다
export const alt = "?! 나라면 — 그 순간, 나라면 어떻게 했을까";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  return new ImageResponse(<SiteOgImage />, { ...size, fonts: await ogFonts() });
}
