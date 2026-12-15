import { ImageResponse } from "next/og";
import { contentReader } from "@/composition";
import { EventOgImage, ogFonts, SiteOgImage } from "@/features/brand/og";

// 사건별 트위터(X) 카드 그림. opengraph-image와 같은 그림
export const alt = "OPIS-EDU 사건 카드 — 제목·날짜·호기·INES 등급";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export async function generateStaticParams() {
  const events = await contentReader.listEvents();
  return events.map((e) => ({ id: e.id }));
}

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = await contentReader.getEvent(decodeURIComponent(id));
  return new ImageResponse(event ? <EventOgImage event={event} /> : <SiteOgImage />, {
    ...size,
    fonts: await ogFonts(),
  });
}
