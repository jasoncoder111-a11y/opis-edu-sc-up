/**
 * 사이트 이름·소개 문구·공유 미리보기 메타데이터 (12_브랜딩_로고_OG계획).
 * 로고는 시안 A "갈림길"을 잠정 적용했다 (KO 선택 전).
 */
import type { Metadata } from "next";

export const SITE_NAME = "OPIS-EDU";
export const SITE_SUBTITLE = "사건으로 배우는 안전문화";
export const SITE_DESCRIPTION = "원전 사건 보고서로 배우는 안전문화 시뮬레이션";
/** 공유 이미지·소개 문구에 붙이는 비공식 표기. 기관 로고는 쓰지 않는다 */
export const DISCLAIMER = "KINS OPIS 공개 보고서 기반 · 비공식 교육용";

/**
 * 공유 이미지 등 절대 주소의 기준. NEXT_PUBLIC_SITE_URL → Vercel 운영 주소 → Vercel 배포 주소 → 로컬 순.
 * 사내망 Docker 배포(TRD 9절)는 NEXT_PUBLIC_SITE_URL만 넣으면 된다.
 */
export function siteUrl(env: Record<string, string | undefined> = process.env): URL {
  const explicit = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) {
    try {
      return new URL(explicit);
    } catch {
      // 잘못된 값이면 아래 순서로 넘어간다
    }
  }
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || env.VERCEL_URL?.trim();
  if (vercel) return new URL(`https://${vercel}`);
  return new URL(`http://localhost:${env.PORT?.trim() || "3000"}`);
}

const OG_BASE = { type: "website", siteName: SITE_NAME, locale: "ko_KR" } as const;

/** 레이아웃 기본값: 하위 화면이 openGraph를 따로 정하지 않으면 이 값을 물려받는다 */
export const rootSocialMetadata: Pick<Metadata, "openGraph" | "twitter"> = {
  openGraph: { ...OG_BASE, title: SITE_NAME, description: `${SITE_DESCRIPTION} · ${DISCLAIMER}` },
  twitter: { card: "summary_large_image", title: SITE_NAME, description: `${SITE_DESCRIPTION} · ${DISCLAIMER}` },
};

/** 사이트 기본 공유 그림(app/opengraph-image·twitter-image) */
const SITE_OG_IMAGE = { url: "/opengraph-image", width: 1200, height: 630, alt: `${SITE_NAME} — ${SITE_DESCRIPTION}` };
const SITE_TWITTER_IMAGE = { ...SITE_OG_IMAGE, url: "/twitter-image" };

/**
 * 화면별 공유 미리보기 문구. openGraph·twitter는 부모 값을 통째로 덮어 상위의 공유 그림까지 사라지므로
 * 공통 필드와 사이트 기본 그림을 함께 넣는다. 자기 opengraph-image 파일이 있는 화면(사건 상세)은
 * `ownImage: true`로 그림을 비워 둔다 (페이지의 images가 같은 경로 파일보다 우선하기 때문).
 */
export function socialMetadata(page: string, description: string, opts: { ownImage?: boolean } = {}): Metadata {
  const title = `${page} · ${SITE_NAME}`;
  return {
    title,
    description,
    openGraph: { ...OG_BASE, title, description, ...(opts.ownImage ? {} : { images: [SITE_OG_IMAGE] }) },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      ...(opts.ownImage ? {} : { images: [SITE_TWITTER_IMAGE] }),
    },
  };
}
