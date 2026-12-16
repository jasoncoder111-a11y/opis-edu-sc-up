/**
 * 첫 사용 가이드 판정 (09_첫사용가이드 6절, T9.2 — 파일럿 전 최소 범위: 첫 실행 흐름만). 순수 함수만.
 * 진행 상태는 진도 스냅샷(Progress.guide)에 둔다. 새 표 없음.
 */
import type { JobMode } from "./scenario";

export interface GuideState {
  /** 첫 실행 흐름(직무 → 체험 시나리오)을 끝냈거나 "나중에 하기"를 골랐다 */
  firstRunDone: boolean;
}

export const emptyGuide: GuideState = { firstRunDone: false };

/**
 * 저장된 값 복원. 이 항목이 생기기 전 기록은 이미 앱을 써 본 사람(직무를 골랐거나 시나리오를 끝냄)이면
 * 끝낸 것으로 본다 — 기존 사용자에게 첫 실행 안내를 다시 띄우지 않는다.
 */
export function normalizeGuide(raw: unknown, legacy: { jobMode: JobMode | null; completedCount: number }): GuideState {
  if (raw && typeof raw === "object" && typeof (raw as GuideState).firstRunDone === "boolean") {
    return { firstRunDone: (raw as GuideState).firstRunDone };
  }
  return { firstRunDone: legacy.jobMode !== null || legacy.completedCount > 0 };
}

export type FirstRunStep = "job" | "trial" | "done";

/** 첫 실행 흐름에서 지금 할 단계: 직무 고르기 → 체험 시나리오 → 끝 */
export function firstRunStep(p: { jobMode: JobMode | null; guide: GuideState }): FirstRunStep {
  if (p.guide.firstRunDone) return "done";
  return p.jobMode === null ? "job" : "trial";
}

export interface TrialCandidate {
  id: string;
  jobMode: JobMode;
  sceneCount: number;
}

/**
 * 체험 시나리오 고르기: 내 직무 시나리오 중 장면이 가장 적은 것, 없으면 전체에서 장면이 가장 적은 것.
 * 장면 수가 같으면 목록 순서를 따른다. 후보가 없으면 undefined (체험 단계를 건너뛴다).
 */
export function pickTrialScenario<T extends TrialCandidate>(scenarios: readonly T[], jobMode: JobMode | null): T | undefined {
  const shortest = (list: readonly T[]) =>
    list.reduce<T | undefined>((best, s) => (!best || s.sceneCount < best.sceneCount ? s : best), undefined);
  return shortest(scenarios.filter((s) => s.jobMode === jobMode)) ?? shortest(scenarios);
}
