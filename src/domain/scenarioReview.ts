/** 시나리오 검수·게시 (T6.3, 03_PRD F-ADM-03·04). 순수 함수만. 상태 값은 DB scenarios.status 제약과 같다. */
import type { ContentStatus } from "./event";
import { parseUuid } from "./figureReview";
import type { JobMode, QaStatus } from "./scenario";

export const REVIEW_STATUSES = ["review", "draft", "published"] as const satisfies readonly ContentStatus[];
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = {
  review: "검수 대기",
  draft: "초안·반려",
  published: "게시",
};

export const JOB_MODE_LABEL: Record<JobMode, string> = {
  operator: "운전원",
  maintenance: "정비원",
  other: "기타 직무",
};

export const QA_STATUS_LABEL: Record<QaStatus, string> = {
  passed: "AI 검수 통과",
  needs_attention: "주의 필요",
  pending: "AI 검수 전",
};

/** pipeline/authored.py가 qa_runs.details.generator_profile에 남기는 값 (Claude가 직접 작성한 콘텐츠) */
export const AUTHORED_PROFILE = "authored";

/** 검수 화면 배지. authored = Claude 직접 작성 · 규칙 검사만 통과 (평가 모델 없음, 12-15 결정) */
export type QaBadge = QaStatus | "authored";

export const QA_BADGE_LABEL: Record<QaBadge, string> = {
  ...QA_STATUS_LABEL,
  authored: "Claude 작성 · 규칙 통과",
};

/**
 * qa_status와 마지막 회차로 배지를 정한다. 직접 작성(생성 프로필 authored)이고 평가 모델이 없으면
 * qa_status=passed라도 "AI 검수 통과"가 아니다 (규칙 검사만 통과). 평가 모델 채점(--second-opinion)이 있으면 qa_status 그대로.
 */
export function qaBadge(qaStatus: QaStatus, lastRun: Pick<QaRunSummary, "generatorProfile" | "evaluatorModel"> | null): QaBadge {
  if (qaStatus === "passed" && lastRun?.generatorProfile === AUTHORED_PROFILE && !lastRun.evaluatorModel) return "authored";
  return qaStatus;
}

/** DB review_scenario(p_action) 값 */
export const REVIEW_ACTIONS = ["publish", "send_back", "unpublish"] as const;
export type ReviewAction = (typeof REVIEW_ACTIONS)[number];

export const REVIEW_ACTION_LABEL: Record<ReviewAction, string> = {
  publish: "게시",
  send_back: "반려",
  unpublish: "게시 내리기",
};

/** 시나리오를 게시하려면 승인해야 하는 서로 다른 검수자 수 (DB review_scenario와 같은 규칙) */
export const APPROVALS_REQUIRED = 2;

/** 지금 내용의 승인 상태. 2인 승인 마이그레이션(026) 전 DB면 없다(null) → 승인 1번으로 게시되던 때의 화면 */
export interface ScenarioApproval {
  /** 이 화면이 읽은 내용 번호. 승인할 때 함께 보내 그 사이 바뀐 내용을 승인하지 않게 한다 */
  rev: number;
  /** 지금 내용을 승인한 검수자가 있는지 (있으면 1/2) */
  firstApproved: boolean;
  /** 그 승인이 내가 한 것인지 */
  mine: boolean;
}

/** 버튼 문구. 2인 승인이면 '게시' 동작은 첫 승인 또는 승인+게시다 */
export function reviewActionLabel(action: ReviewAction, approval: ScenarioApproval | null): string {
  if (action !== "publish" || !approval) return REVIEW_ACTION_LABEL[action];
  return approval.firstApproved ? "승인하고 게시" : "승인";
}

/** 폼에서 온 내용 번호. 없거나 잘못된 값이면 null */
export function parseSeenRev(raw: unknown): number | null {
  return typeof raw === "string" && /^\d{1,9}$/.test(raw) ? Number(raw) : null;
}

/** reviews.decision 값 → 화면 문구 */
export const REVIEW_DECISION_LABEL: Record<string, string> = {
  first_approve: `승인 1/${APPROVALS_REQUIRED}`,
  approve: "게시",
  request_changes: "반려",
  unpublish: "게시 내림",
  edit: "고침",
};

export function parseReviewStatus(raw: unknown): ReviewStatus | null {
  return typeof raw === "string" && (REVIEW_STATUSES as readonly string[]).includes(raw) ? (raw as ReviewStatus) : null;
}

export function parseReviewAction(raw: unknown): ReviewAction | null {
  return typeof raw === "string" && (REVIEW_ACTIONS as readonly string[]).includes(raw) ? (raw as ReviewAction) : null;
}

/** 지금 상태에서 할 수 있는 검수 동작 (DB 함수 review_scenario와 같은 규칙) */
export function reviewActions(status: ContentStatus, approval: ScenarioApproval | null = null): ReviewAction[] {
  if (status === "published") return ["unpublish"];
  // 이미 승인한 사람에게는 승인 버튼을 다시 보이지 않는다 (눌러도 DB가 1명으로 센다)
  return approval?.mine ? ["send_back"] : ["publish", "send_back"];
}

/** 아직 풀리지 않은 반려 사유 */
export interface RejectionNote {
  comment: string;
  createdAt: string;
}

/** 시나리오별 최근 반려 사유. 반려 뒤에 게시된 적이 있으면 해결된 것으로 본다 (pipeline/feedback.py와 같은 규칙) */
export function openRejections(
  rows: { targetId: string; decision: string; comment: string | null; createdAt: string }[],
): Map<string, RejectionNote> {
  const latest = new Map<string, (typeof rows)[number]>();
  for (const r of rows) {
    if (r.decision !== "request_changes" && r.decision !== "approve") continue;
    const cur = latest.get(r.targetId);
    if (!cur || r.createdAt > cur.createdAt) latest.set(r.targetId, r);
  }
  const out = new Map<string, RejectionNote>();
  for (const [id, r] of latest) {
    if (r.decision === "request_changes" && r.comment?.trim()) out.set(id, { comment: r.comment.trim(), createdAt: r.createdAt });
  }
  return out;
}

export const REVIEW_NOTE_MAX = 2000;

/** 메모 정리. 반려는 사유가 꼭 있어야 한다. 잘못이면 문구, 아니면 정리한 메모(null 가능) */
export function checkReviewNote(action: ReviewAction, raw: unknown): { ok: true; note: string | null } | { ok: false; message: string } {
  const note = typeof raw === "string" ? raw.trim() : "";
  if (note.length > REVIEW_NOTE_MAX) return { ok: false, message: `메모는 ${REVIEW_NOTE_MAX}자 이하로 적어 주세요.` };
  if (action === "send_back" && !note) return { ok: false, message: "반려 사유를 적어 주세요. 다음 수정 때 이 사유를 보고 고쳐요." };
  return { ok: true, note: note || null };
}

/** 주소 쿼리 ?status= → 목록 필터. 기본은 검수 대기 */
export function parseScenarioListStatus(params: Record<string, string | string[] | undefined>): ReviewStatus {
  const raw = Array.isArray(params.status) ? params.status[0] : params.status;
  return parseReviewStatus(raw) ?? "review";
}

export function scenarioReviewHref(status: ReviewStatus): string {
  return status === "review" ? "/admin/scenarios" : `/admin/scenarios?status=${status}`;
}

export function scenarioDetailHref(id: string): string {
  return `/admin/scenarios?id=${encodeURIComponent(id)}`;
}

export { parseUuid as parseScenarioId };

/** qa_runs 한 회차 (화면에 쓰는 값만) */
export interface QaRunSummary {
  iteration: number;
  scores: Record<string, number> | null;
  ruleProblems: string[];
  warnings: string[];
  passed: boolean;
  /** 생성 프로필 이름 (qa_runs.details.generator_profile). 직접 작성이면 AUTHORED_PROFILE */
  generatorProfile: string | null;
  /** 평가 모델. 없으면 평가 모델 채점 없이 규칙 검사만 한 회차 */
  evaluatorModel: string | null;
}

/** 대상별 마지막 회차 (iteration이 가장 큰 행) */
export function latestRuns<T extends { targetId: string; iteration: number }>(runs: T[]): Map<string, T> {
  const out = new Map<string, T>();
  for (const r of runs) {
    const cur = out.get(r.targetId);
    if (!cur || r.iteration > cur.iteration) out.set(r.targetId, r);
  }
  return out;
}

/** 통과선(pipeline/rubrics.json) 대비 점수. 점수가 빠진 항목도 미달로 본다 (파이프라인 failed_criteria와 같은 규칙) */
export interface ScoreCell {
  key: string;
  label: string;
  score: number | null;
  min: number;
  ok: boolean;
}

export function scoreCells(scores: Record<string, number> | null, rubric: Record<string, { label: string; min: number }>): ScoreCell[] {
  return Object.entries(rubric).map(([key, spec]) => {
    const v = scores?.[key];
    const score = typeof v === "number" ? v : null;
    return { key, label: spec.label.split(":")[0], score, min: spec.min, ok: score !== null && score >= spec.min };
  });
}

/** 점수 요약 한 줄: "citation 3/5 · source_match 5/5 …" 대신 미달 항목 수 */
export function belowCount(cells: ScoreCell[]): number {
  return cells.filter((c) => !c.ok).length;
}

/** jsonb 배열 → 문자열 배열 (형식이 다르면 버린다) */
export function toStringList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/** jsonb 점수 → {항목: 정수} */
export function toScores(v: unknown): Record<string, number> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, number> = {};
  for (const [k, x] of Object.entries(v)) if (typeof x === "number") out[k] = x;
  return out;
}
