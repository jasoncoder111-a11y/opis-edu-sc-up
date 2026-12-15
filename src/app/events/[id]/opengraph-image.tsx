import { ImageResponse } from "next/og";
import { contentReader } from "@/composition";
import { EventOgImage, ogFonts, SiteOgImage } from "@/features/brand/og";

// 사건별 공유 그림: OPIS 공개 사실(제목·날짜·호기·등급)만 (12_브랜딩_로고_OG계획 4절). 사건 상세는 로그인 없이 열린다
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
