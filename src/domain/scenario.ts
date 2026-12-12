/** 시뮬레이션 콘텐츠 타입 (TRD 4절 scenarios·scenes·choices). */
import type { ContentStatus } from "./event";

export type JobMode = "operator" | "maintenance" | "other";
export type QaStatus = "pending" | "passed" | "needs_attention";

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
  causeChain: string[];
  lessons: string[];
  scenes: Scene[];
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
