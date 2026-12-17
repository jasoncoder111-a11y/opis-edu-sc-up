/** 스태프(검수자·관리자) 시나리오 검수·게시 포트 (T6.3). 실제 권한 검사는 DB(RLS is_staff, review_scenario 함수)가 한 번 더 한다. */
import type { ContentStatus } from "@/domain/event";
import type { Citation, JobMode, QaStatus } from "@/domain/scenario";
import type { QaRunSummary, RejectionNote, ReviewAction, ReviewStatus, ScenarioApproval } from "@/domain/scenarioReview";

export interface ReviewEventInfo {
  /** 앱 사건 id (폴더명 YYYY-MM-DD_호기). 없으면 null */
  sourceFolder: string | null;
  eventDate: string;
  unit: string;
  title: string;
  /** 사건이 게시 전이면 시나리오를 게시해도 학습자에게 안 보인다 (RLS) */
  published: boolean;
}

export interface ScenarioReviewListItem {
  id: string;
  title: string;
  jobMode: JobMode;
  version: number;
  status: ContentStatus;
  qaStatus: QaStatus;
  qaIterations: number;
  event: ReviewEventInfo;
  /** 마지막 검수루프 회차. 기록이 없으면 null */
  lastRun: QaRunSummary | null;
  /** 2인 승인 상태. 마이그레이션 026 전 DB면 null */
  approval: ScenarioApproval | null;
}

export interface ScenarioReviewList {
  status: ReviewStatus;
  counts: Record<ReviewStatus, number>;
  /** 1/2 승인된 것 먼저, 그다음 최신 사건 순 */
  items: ScenarioReviewListItem[];
  /** 초안·반려 목록에서만: 시나리오 id → 아직 풀리지 않은 최근 반려 사유 */
  rejections: Map<string, RejectionNote>;
}

export interface ReviewChoice {
  id: string;
  label: string;
  isBest: boolean;
  outcomeText: string | null;
  whyPlausible: string | null;
  missedCues: string | null;
  correctAction: string | null;
  citations: Citation[];
  evidence: string[];
}

export interface ReviewScene {
  id: string;
  seq: number;
  clockLabel: string | null;
  narrative: string;
  question: string;
  visibleInfo: string[];
  choices: ReviewChoice[];
}

export interface ReviewQaRun extends QaRunSummary {
  feedback: string | null;
  generatorModel: string | null;
  createdAt: string;
}

export interface ReviewHistoryItem {
  decision: string;
  /** 고친 기록(decision 'edit')이면 '표.열' */
  reasonCode: string | null;
  comment: string | null;
  createdAt: string;
  /** 지금 로그인한 검수자가 남긴 기록인지 (다른 사람 이름은 보이지 않는다) */
  mine: boolean;
}

export interface ReviewProvenance {
  model: string | null;
  modelsUsed: string[];
  promptVersion: string | null;
  generatedAt: string;
}

export interface ScenarioReviewDetail extends ScenarioReviewListItem {
  summary: string | null;
  difficulty: number;
  reviewedAt: string | null;
  causeChain: string[];
  lessons: string[];
  scenes: ReviewScene[];
  /** 회차 오름차순 */
  runs: ReviewQaRun[];
  /** 최신순 */
  history: ReviewHistoryItem[];
  provenance: ReviewProvenance | null;
}

/**
 * 쓰기 결과. status는 바뀐 상태이고 approved_once는 첫 승인(게시 전 1/2).
 * denied: 스태프 아님·로그인 전, invalid: 지금 상태에서 할 수 없는 동작·사유 없음, stale: 화면을 연 뒤 내용이 바뀜, failed: 그 밖
 */
export type ScenarioReviewWriteResult =
  | { ok: true; status: ContentStatus | "approved_once" }
  | { ok: false; reason: "denied" | "invalid" | "stale" | "failed" };

export interface ScenarioReviewAdmin {
  /** 로그인한 사용자가 스태프(reviewer·admin)인지 */
  isStaff(): Promise<boolean>;
  /** 스태프가 아니거나 로그인 전이면 null */
  list(status: ReviewStatus): Promise<ScenarioReviewList | null>;
  /** 스태프가 아니면 null, 없는 시나리오면 undefined */
  get(id: string): Promise<ScenarioReviewDetail | null | undefined>;
  act(id: string, action: ReviewAction, note: string | null, seenRev: number | null): Promise<ScenarioReviewWriteResult>;
}
