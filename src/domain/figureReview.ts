/** 관리자 그림 검수·게시 (T6.3 일부). 순수 함수만. 상태 값은 DB figures.status 제약과 같다. */
export const FIGURE_STATUSES = ["draft", "review", "published"] as const;
export type FigureStatus = (typeof FIGURE_STATUSES)[number];

export const FIGURE_STATUS_LABEL: Record<FigureStatus, string> = {
  draft: "초안",
  review: "보류",
  published: "게시",
};

/** 상태를 바꾸는 버튼 문구 (현재 상태 버튼은 보여주지 않는다) */
export const FIGURE_ACTION_LABEL: Record<FigureStatus, string> = {
  published: "게시",
  review: "보류",
  draft: "초안으로",
};

export const FIGURE_PAGE_SIZE = 24;

export interface FigureReviewFilter {
  /** events.id (uuid). null이면 전체 사건 */
  eventId: string | null;
  /** null이면 전체 상태 */
  status: FigureStatus | null;
  /** 1부터 */
  page: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function parseUuid(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  return UUID_RE.test(v) ? v : null;
}

export function parseFigureStatus(raw: unknown): FigureStatus | null {
  return typeof raw === "string" && (FIGURE_STATUSES as readonly string[]).includes(raw) ? (raw as FigureStatus) : null;
}

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** 주소 쿼리(?event=&status=&page=)를 필터로. 잘못된 값은 버린다. */
export function parseFigureFilter(params: Record<string, string | string[] | undefined>): FigureReviewFilter {
  const page = Number.parseInt(first(params.page) ?? "", 10);
  return {
    eventId: parseUuid(first(params.event)),
    status: parseFigureStatus(first(params.status)),
    page: Number.isFinite(page) && page >= 1 ? page : 1,
  };
}

/** 필터를 주소로. 기본값(전체·1쪽)은 생략한다. */
export function figureReviewHref(filter: FigureReviewFilter): string {
  const q = new URLSearchParams();
  if (filter.eventId) q.set("event", filter.eventId);
  if (filter.status) q.set("status", filter.status);
  if (filter.page > 1) q.set("page", String(filter.page));
  const s = q.toString();
  return s ? `/admin/figures?${s}` : "/admin/figures";
}

export function pageCount(total: number, size = FIGURE_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / size));
}

/** 쪽 번호를 범위 안으로 맞춘다 */
export function clampPage(page: number, total: number, size = FIGURE_PAGE_SIZE): number {
  return Math.min(Math.max(1, Math.floor(page)), pageCount(total, size));
}

/** Supabase range(from, to)용 0부터 시작하는 포함 구간 */
export function pageRange(page: number, size = FIGURE_PAGE_SIZE): { from: number; to: number } {
  const from = (Math.max(1, Math.floor(page)) - 1) * size;
  return { from, to: from + size - 1 };
}

/**
 * 현재 상태에서 누를 수 있는 상태 변경 (게시 → 보류 → 초안 순).
 * 게시됐지만 검수(qa_status=passed) 전인 그림은 "게시"를 다시 눌러 검수를 마칠 수 있다.
 */
export function figureActions(current: FigureStatus, qaPassed = true): FigureStatus[] {
  return (["published", "review", "draft"] as const).filter((s) => s !== current || (s === "published" && !qaPassed));
}

/**
 * 관리자가 상태를 바꿀 때 figures 표에 쓰는 값.
 * 게시는 관리자가 그림을 눈으로 확인한 것이므로 검수 통과(qa_status=passed)도 함께 기록한다
 * (학습자 화면은 status=published 이고 qa_status=passed 일 때만 "미검수" 표시를 뗀다).
 * 초안·보류로 되돌릴 때는 qa_status를 그대로 둔다 (게시 전이라 학습자에게 보이지 않는다).
 */
export function figureStatusPatch(status: FigureStatus): { status: FigureStatus; qa_status?: "passed" } {
  return status === "published" ? { status, qa_status: "passed" } : { status };
}

/** 게시됐고 검수까지 통과했는지 (학습자에게 "미검수" 표시 없이 보이는 그림) */
export function isFigureReviewed(status: FigureStatus, qaStatus: string | null): boolean {
  return status === "published" && qaStatus === "passed";
}

/**
 * 관리자 그림 카드의 AI 캡션 라벨 (T2.10). 게시(관리자 육안 검수)하면 캡션·대체 텍스트도 함께 본 것으로 보고,
 * 학습자 갤러리는 그때부터 AI 대체 텍스트를 img alt로 쓴다 (domain/figure.ts figureAlt).
 */
export function aiCaptionLabel(status: FigureStatus, qaPassed: boolean): string {
  return isFigureReviewed(status, qaPassed ? "passed" : null) ? "AI 생성 · 관리자 게시" : "AI 생성 · 검수 전";
}

export type FigureStatusCounts = Record<FigureStatus, number>;

export function totalCount(counts: FigureStatusCounts): number {
  return FIGURE_STATUSES.reduce((sum, s) => sum + counts[s], 0);
}

/** "모두 게시"가 바꿀 그림 수: 초안·보류 + 게시됐지만 검수 전 */
export function bulkPublishCount(counts: FigureStatusCounts, unreviewedPublished: number): number {
  return counts.draft + counts.review + Math.max(0, unreviewedPublished);
}
