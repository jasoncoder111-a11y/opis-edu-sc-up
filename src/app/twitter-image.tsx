import { ImageResponse } from "next/og";
import { ogFonts, SiteOgImage } from "@/features/brand/og";

export const alt = "?! 나라면 — 그 순간, 나라면 어떻게 했을까";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  return new ImageResponse(<SiteOgImage />, { ...size, fonts: await ogFonts() });
}
