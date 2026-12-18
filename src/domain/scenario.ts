/** 시뮬레이션 콘텐츠 타입 (TRD 4절 scenarios·scenes·choices). */
import type { ContentStatus } from "./event";

export type JobMode = "operator" | "maintenance" | "other";
export type QaStatus = "pending" | "passed" | "needs_attention";

/** 원인유형 태그 (03_PRD F-GAM-02 배지 원인유형 + 기타). pipeline/schemas.py `CauseTag`와 같은 값. */
export const CAUSE_TAGS = ["절차 준수", "운전경험(OE) 활용", "비상조치", "확인 수단", "CAP", "기타"] as const;
export type CauseTag = (typeof CAUSE_TAGS)[number];

export function isCauseTag(v: unknown): v is CauseTag {
  return typeof v === "string" && (CAUSE_TAGS as readonly string[]).includes(v);
}

export interface Citation {
  document: "investigation" | "grade";
  section?: string;
  page?: number;
}

export interface Choice {
  id: string;
  label: string;
  isBest: boolean;
  outcomeText: string; // 실제로는…
  whyPlausible: string; // 당시엔 왜 그럴듯했나
  missedCues: string; // 놓친 단서
  correctAction: string; // 이렇게 하면 돼요
  citations: Citation[];
}

export interface Scene {
  id: string;
  seq: number;
  clockLabel: string;
  narrative: string;
  visibleInfo: string[]; // 그 시점에 알 수 있는 정보만 (사후편향 방지)
  question: string;
  choices: Choice[];
  /**
   * 이 장면의 판단이 연습시키는 원인유형 (배지 진척 근거, 선택).
   * DB 시나리오는 읽을 때 사건의 게시된 원인 행에서 계산한다 (`deriveSceneCauseTags`, 04_TRD 4절).
   * 저장소 예시 시나리오는 사이드카 파일로 보충한다.
   */
  causeTags?: CauseTag[];
}

export interface Scenario {
  id: string;
  eventId: string;
  jobMode: JobMode;
  title: string;
  summary: string;
  difficulty: number;
  status: ContentStatus;
  qaStatus: QaStatus;
  /** 사람 검수 전 예시 콘텐츠면 true → 화면에 "예시 · 미검수" 표시 */
  isSample: boolean;
  /** 사람이 검수해 게시한 시각 (DB scenarios.reviewed_at). 저장소 예시에는 없다 */
  reviewedAt?: string | null;
  causeChain: string[];
  lessons: string[];
  scenes: Scene[];
}

/**
 * 사람이 검수해 게시한 콘텐츠인지. AI 검수루프 결과(qaStatus)와 별개로, 사람 게시(reviewedAt)가 있어야 한다
 * (AI 미달 needs_attention도 사람이 확인해 게시할 수 있다). false면 화면에 SampleLabel을 보여준다.
 */
export function isHumanReviewed(s: Pick<Scenario, "isSample" | "status" | "reviewedAt">): boolean {
  return !s.isSample && s.status === "published" && !!s.reviewedAt;
}

/** 장면 id → 원인유형 태그 사이드카를 시나리오에 합친다 (파이프라인이 태그를 채우기 전 임시 보충). */
export function withSceneCauseTags(s: Scenario, tags: Record<string, readonly string[]>): Scenario {
  return {
    ...s,
    scenes: s.scenes.map((scene) => {
      const t = tags[scene.id];
      return t ? { ...scene, causeTags: t.filter(isCauseTag) } : scene;
    }),
  };
}

/** 콘텐츠 규칙 검사 (TRD 6-1 규칙 기반 사전 검사의 최소 버전). 문제 목록을 돌려준다. */
export function validateScenario(s: Scenario): string[] {
  const problems: string[] = [];
  if (s.scenes.length === 0) problems.push("장면이 없습니다");
  s.scenes.forEach((scene, i) => {
    if (scene.seq !== i + 1) problems.push(`${scene.id}: seq 순서가 맞지 않습니다`);
    const best = scene.choices.filter((c) => c.isBest).length;
    if (best !== 1) problems.push(`${scene.id}: 최선 선택지는 1개여야 합니다 (${best}개)`);
    if (scene.choices.length < 2) problems.push(`${scene.id}: 선택지가 2개 이상이어야 합니다`);
    for (const t of scene.causeTags ?? [])
      if (!isCauseTag(t)) problems.push(`${scene.id}: 알 수 없는 원인유형 태그 ${t}`);
    for (const c of scene.choices) {
      if (c.citations.length === 0) problems.push(`${c.id}: 근거 인용이 없습니다`);
      if (!c.whyPlausible || !c.missedCues || !c.correctAction)
        problems.push(`${c.id}: 해설 3요소가 비어 있습니다`);
      if (BLAME_WORDS.some((w) => (c.outcomeText + c.whyPlausible).includes(w)))
        problems.push(`${c.id}: 비난 표현이 있습니다`);
    }
  });
  return problems;
}

/** 금칙어 (UX 1절 톤: 비난 금지) */
export const BLAME_WORDS = ["틀렸습니다", "실수했", "잘못했", "부주의", "한심"];
