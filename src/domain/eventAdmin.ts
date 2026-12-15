/**
 * 관리자 사건 관리 (T6.2, 03_PRD F-ADM-06). 순수 함수만.
 * 상태 값은 DB events.status 제약(draft/review/published)과 같다. 원인유형 태그는 CAUSE_TAGS(파이프라인과 같은 값)만.
 */
import type { ContentStatus } from "./event";
import { CAUSE_TAGS, isCauseTag, type CauseTag } from "./scenario";
import { parseUuid } from "./figureReview";

export const EVENT_STATUSES = ["draft", "review", "published"] as const satisfies readonly ContentStatus[];

export const EVENT_STATUS_LABEL: Record<ContentStatus, string> = {
  draft: "초안",
  review: "검토 중",
  published: "게시",
};

/** 상태를 바꾸는 버튼 문구 */
export const EVENT_ACTION_LABEL: Record<ContentStatus, string> = {
  published: "게시",
  review: "검토 중으로",
  draft: "초안으로",
};

/** 등급 필터 선택지 (INES 0~7) */
export const INES_GRADES = [0, 1, 2, 3, 4, 5, 6, 7] as const;

export interface EventAdminFilter {
  /** null이면 전체 상태 */
  status: ContentStatus | null;
  /** null이면 전체 등급 */
  grade: number | null;
  /** 상세로 볼 사건 (events.id). null이면 목록 */
  id: string | null;
}

export function parseEventStatus(raw: unknown): ContentStatus | null {
  return typeof raw === "string" && (EVENT_STATUSES as readonly string[]).includes(raw) ? (raw as ContentStatus) : null;
}

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function parseGrade(raw: string | undefined): number | null {
  if (raw === undefined || !/^\d$/.test(raw)) return null;
  const n = Number(raw);
  return (INES_GRADES as readonly number[]).includes(n) ? n : null;
}

/** 주소 쿼리(?status=&grade=&id=)를 필터로. 잘못된 값은 버린다. */
export function parseEventAdminFilter(params: Record<string, string | string[] | undefined>): EventAdminFilter {
  return {
    status: parseEventStatus(first(params.status)),
    grade: parseGrade(first(params.grade)),
    id: parseUuid(first(params.id)),
  };
}

/** 필터를 주소로. 기본값(전체)은 생략한다. */
export function eventAdminHref(filter: Partial<EventAdminFilter>): string {
  const q = new URLSearchParams();
  if (filter.id) q.set("id", filter.id);
  if (filter.status) q.set("status", filter.status);
  if (filter.grade !== null && filter.grade !== undefined) q.set("grade", String(filter.grade));
  const s = q.toString();
  return s ? `/admin/events?${s}` : "/admin/events";
}

/** 현재 상태에서 바꿀 수 있는 상태 (게시 → 검토 중 → 초안 순, 현재 상태 제외) */
export function eventStatusActions(current: ContentStatus): ContentStatus[] {
  return (["published", "review", "draft"] as const).filter((s) => s !== current);
}

/** 상태 변경 확인 단계에 보여 줄 영향 안내. 게시·게시 내리기는 학습자 화면과 AI 조사관 캐시에 영향이 있다 */
export function eventStatusNotice(from: ContentStatus, to: ContentStatus): string {
  if (to === "published") {
    return "게시하면 학습자에게 이 사건과, 사건 안에서 따로 게시된 시나리오·분석·그림이 보이기 시작해요.";
  }
  if (from === "published") {
    return "게시를 내리면 학습자에게서 이 사건의 시나리오·분석·그림·AI 조사관 근거가 모두 사라지고, AI 조사관 답변 캐시가 전부 비워져요.";
  }
  return "게시 전 상태끼리 바꾸는 것이라 학습자 화면은 달라지지 않아요.";
}

/**
 * 원인 1개의 원인유형 태그 보정 값. 정해진 태그(CAUSE_TAGS)만, 중복 없이 정해진 순서로.
 * 모르는 값이 섞였거나 하나도 없으면 null (파이프라인 스키마도 원인마다 태그 1개 이상).
 */
export function parseCauseTags(raw: readonly unknown[]): CauseTag[] | null {
  if (raw.length === 0 || !raw.every(isCauseTag)) return null;
  const set = new Set(raw);
  return CAUSE_TAGS.filter((t) => set.has(t));
}

/** "true"/"false" 폼 값 → 불리언. 그 밖은 null */
export function parseFlag(raw: unknown): boolean | null {
  return raw === "true" ? true : raw === "false" ? false : null;
}
