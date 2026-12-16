/**
 * 공유 미리보기 그림(next/og ImageResponse, 1200×630). 사이트 기본 그림과 사건별 그림 (12_브랜딩_로고_OG계획 4절).
 * 사건 그림에는 OPIS 공개 사실(제목·날짜·호기·INES 등급·안전문화 결여 상향)만 넣는다. AI 생성 문구·캐릭터 금지.
 * 빌드 때 미리 그려 두므로 글꼴 파일은 빌드 환경에서만 읽는다.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { OpisEvent } from "@/domain/event";
import { BRAND } from "./colors";
import { MARK_BANG, MARK_DOT_R, MARK_DOTS, MARK_QUESTION } from "./mark";
import { DISCLAIMER, SITE_DESCRIPTION, SITE_NAME, SITE_SUBTITLE } from "./site";

export const OG_SIZE = { width: 1200, height: 630 };

// Pretendard (SIL OFL 1.1, 기존 의존성). OTF 그대로 넣으면 next/og가 쓰는 글자만 그린다
let fonts: Promise<{ name: string; data: Buffer; weight: 500 | 700; style: "normal" }[]> | undefined;
export function ogFonts() {
  fonts ??= Promise.all([
    readFile(join(process.cwd(), "node_modules/pretendard/dist/public/static/Pretendard-Medium.otf")),
    readFile(join(process.cwd(), "node_modules/pretendard/dist/public/static/Pretendard-Bold.otf")),
  ]).then(([medium, bold]) => [
    { name: "Pretendard", data: medium, weight: 500, style: "normal" },
    { name: "Pretendard", data: bold, weight: 700, style: "normal" },
  ]);
  return fonts;
}

/**
 * 로고 심볼 "?!" (12-16 결정). 같은 도형이 세 곳에 있다: 여기(공유 그림), features/shell/TopBar.tsx(상단 바), src/app/icon.svg.
 * 도형 값은 features/brand/mark.ts — 바꾸면 icon.svg(값을 직접 씀)도 함께 고치고 npm run gen:icons
 */
export function BrandMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64">
      <rect width="64" height="64" rx="14" fill={BRAND.primary} />
      <path d={MARK_QUESTION} stroke={BRAND.onPrimary} strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d={MARK_BANG} stroke={BRAND.onPrimary} strokeWidth="6.5" strokeLinecap="round" fill="none" />
      {MARK_DOTS.map(([cx, cy]) => (
        <circle key={cx} cx={cx} cy={cy} r={MARK_DOT_R} fill={BRAND.onPrimary} />
      ))}
    </svg>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 80px 56px",
        background: BRAND.bg,
        borderTop: `12px solid ${BRAND.primary}`,
        color: BRAND.ink,
        fontFamily: "Pretendard",
      }}
    >
      {children}
    </div>
  );
}

function Footer() {
  return <div style={{ display: "flex", fontSize: 24, fontWeight: 500, color: BRAND.inkSub }}>{DISCLAIMER}</div>;
}

export function SiteOgImage() {
  return (
    <Frame>
      <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
        <BrandMark size={120} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 76, fontWeight: 700, letterSpacing: -1 }}>{SITE_NAME}</div>
          <div style={{ fontSize: 32, fontWeight: 500, color: BRAND.inkSub }}>{SITE_SUBTITLE}</div>
        </div>
      </div>
      <div style={{ display: "flex", fontSize: 48, fontWeight: 700, lineHeight: 1.3, maxWidth: 900, wordBreak: "keep-all" }}>
        {SITE_DESCRIPTION}
      </div>
      <Footer />
    </Frame>
  );
}

function Chip({ children, bg, fg }: { children: string; bg: string; fg: string }) {
  return (
    <div style={{ display: "flex", padding: "6px 20px", borderRadius: 999, background: bg, color: fg, fontSize: 28, fontWeight: 700 }}>
      {children}
    </div>
  );
}

export function EventOgImage({ event }: { event: OpisEvent }) {
  return (
    <Frame>
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <BrandMark size={64} />
        <div style={{ fontSize: 36, fontWeight: 700 }}>{SITE_NAME}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
        <div style={{ display: "flex", fontSize: 30, fontWeight: 500, color: BRAND.inkSub }}>
          {`${event.eventDate.replaceAll("-", ".")} · ${event.unit}`}
        </div>
        <div style={{ display: "flex", fontSize: event.title.length > 34 ? 50 : 58, fontWeight: 700, lineHeight: 1.3, wordBreak: "keep-all" }}>
          {event.title}
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          <Chip bg={BRAND.primarySoft} fg={BRAND.primary}>{`INES ${event.inesGrade}등급`}</Chip>
          {event.safetyCultureUpgrade ? (
            <Chip bg={BRAND.cultureSoft} fg={BRAND.cultureInk}>
              안전문화 결여 상향
            </Chip>
          ) : null}
        </div>
      </div>
      <Footer />
    </Frame>
  );
}
