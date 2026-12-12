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

/** 현재 상태에서 누를 수 있는 상태 변경 (게시 → 보류 → 초안 순) */
export function figureActions(current: FigureStatus): FigureStatus[] {
  return (["published", "review", "draft"] as const).filter((s) => s !== current);
}

export type FigureStatusCounts = Record<FigureStatus, number>;

export function totalCount(counts: FigureStatusCounts): number {
  return FIGURE_STATUSES.reduce((sum, s) => sum + counts[s], 0);
}
