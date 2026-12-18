/**
 * 첫 사용 가이드 판정 (09_첫사용가이드 6절, T9.2). 순수 함수만.
 * - G1 첫 실행 흐름: `firstRunDone`
 * - G2 화면별 첫 방문 안내(말풍선): 본 화면을 `seen`에 남긴다
 * - G3 "처음 5단계": 직무·완료 기록에서 판정하고, 기록으로 알 수 없는 동작(원문 보기·AI 조사관·노트 다시 풀기)은 `done`에 남긴다
 * 진행 상태는 진도 스냅샷(Progress.guide)에 둔다. 새 표 없음.
 */
import type { JobMode } from "./scenario";

/** 첫 방문 안내를 띄우는 화면 (09 G2) */
export const TIP_SCREENS = ["home", "event", "sim", "result", "collection", "me"] as const;
export type TipScreen = (typeof TIP_SCREENS)[number];

/** 진도 기록만으로는 알 수 없어 따로 남기는 동작 (09 G3 ③④⑤) */
export const GUIDE_ACTIONS = ["openedReport", "askedAi", "retriedNote"] as const;
export type GuideAction = (typeof GUIDE_ACTIONS)[number];

/** 한 번 보면 다시 띄우지 않는 안내: 화면별 말풍선 + 5단계 카드("checklist" = 완료 안내를 봤거나 카드를 숨김) */
export type GuideNotice = TipScreen | "checklist";
const NOTICES: readonly string[] = [...TIP_SCREENS, "checklist"];

export interface GuideState {
  /** 첫 실행 흐름(직무 → 체험 시나리오)을 끝냈거나 "나중에 하기"를 골랐다 */
  firstRunDone: boolean;
  /** 이미 본(또는 건너뛴) 안내 */
  seen: GuideNotice[];
  /** 해 본 동작 (5단계 ③④⑤) */
  done: GuideAction[];
}

export const emptyGuide: GuideState = { firstRunDone: false, seen: [], done: [] };

const listOf = <T extends string>(raw: unknown, allowed: readonly string[]): T[] =>
  Array.isArray(raw) ? [...new Set(raw.filter((v): v is T => typeof v === "string" && allowed.includes(v)))] : [];

/**
 * 저장된 값 복원. 이 항목이 생기기 전 기록은 이미 앱을 써 본 사람(직무를 골랐거나 시나리오를 끝냄)이면
 * 첫 실행을 끝낸 것으로 본다 — 기존 사용자에게 첫 실행 안내를 다시 띄우지 않는다.
 * `seen`·`done`이 없는 기록은 빈 목록(말풍선은 화면마다 한 번 보이고, 5단계는 기록으로 판정되는 것만 체크).
 */
export function normalizeGuide(raw: unknown, legacy: { jobMode: JobMode | null; completedCount: number }): GuideState {
  const r = raw && typeof raw === "object" ? (raw as Partial<Record<keyof GuideState, unknown>>) : {};
  return {
    firstRunDone:
      typeof r.firstRunDone === "boolean" ? r.firstRunDone : legacy.jobMode !== null || legacy.completedCount > 0,
    seen: listOf<GuideNotice>(r.seen, NOTICES),
    done: listOf<GuideAction>(r.done, GUIDE_ACTIONS),
  };
}

/** 안내를 봤다고 남긴다. 이미 있으면 같은 값(저장하지 않아도 된다) */
export function markSeen(g: GuideState, notice: GuideNotice): GuideState {
  return g.seen.includes(notice) ? g : { ...g, seen: [...g.seen, notice] };
}

/** 동작을 해 봤다고 남긴다. 이미 있으면 같은 값 */
export function markDone(g: GuideState, action: GuideAction): GuideState {
  return g.done.includes(action) ? g : { ...g, done: [...g.done, action] };
}

/**
 * "처음 안내 다시 보기" (09 G4, T9.6): 첫 실행 표시·본 안내(G2 말풍선, G3 카드 숨김·완료 안내)·해 본 동작(G3 ③④⑤)을 모두 처음으로.
 * 가이드 기록만 되돌린다 — XP·완료·도감·노트·직무 같은 학습 기록은 진도의 다른 칸이라 그대로다.
 * 그래서 5단계 ①직무 ②시나리오 완료는 다시 봐도 체크된 채로 보인다.
 */
export function resetGuide(): GuideState {
  return { firstRunDone: false, seen: [], done: [] };
}

export type FirstRunStep = "job" | "trial" | "done";

/** 첫 실행 흐름에서 지금 할 단계: 직무 고르기 → 체험 시나리오 → 끝 */
export function firstRunStep(p: { jobMode: JobMode | null; guide: GuideState }): FirstRunStep {
  if (p.guide.firstRunDone) return "done";
  return p.jobMode === null ? "job" : "trial";
}

/** 화면당 말풍선 최대 개수 (09 5절) */
export const MAX_TIPS_PER_SCREEN = 3;

/**
 * 이 화면에서 띄울 말풍선. 첫 실행 흐름(G1)을 끝낸 뒤, 그 화면을 처음 볼 때만, 앞에서부터 최대 3개.
 * 첫 실행 전에는 홈 첫 실행 카드가 안내를 맡는다.
 */
export function tipsToShow<T>(g: GuideState, screen: TipScreen, tips: readonly T[]): T[] {
  if (!g.firstRunDone || g.seen.includes(screen)) return [];
  return tips.slice(0, MAX_TIPS_PER_SCREEN);
}

/** "처음 5단계" (09 G3): ① 직무 고르기 ② 체험 시나리오 끝내기 ③ 원문 보기 ④ AI 조사관에게 묻기 ⑤ 노트에서 다시 풀기 */
export const CHECKLIST_STEPS = ["job", "trial", "report", "ask", "retry"] as const;
export type ChecklistStep = (typeof CHECKLIST_STEPS)[number];

export interface ChecklistInput {
  jobMode: JobMode | null;
  completedScenarios: readonly string[];
  guide: GuideState;
}

/** 단계별로 해 봤는지. ② 체험은 시나리오를 하나라도 끝냈으면 끝낸 것으로 본다(체험도 보통 시나리오와 같은 완료 기록) */
export function checklistDone(p: ChecklistInput): Record<ChecklistStep, boolean> {
  return {
    job: p.jobMode !== null,
    trial: p.completedScenarios.length > 0,
    report: p.guide.done.includes("openedReport"),
    ask: p.guide.done.includes("askedAi"),
    retry: p.guide.done.includes("retriedNote"),
  };
}

export type ChecklistView =
  | { kind: "hidden" }
  | { kind: "steps"; done: Record<ChecklistStep, boolean>; count: number; next: ChecklistStep }
  | { kind: "complete" };

/**
 * 홈 "처음 5단계" 카드 상태. 첫 실행 흐름 중이면(홈 첫 실행 카드가 대신 보임) 또는 숨겼거나 완료 안내를 봤으면 hidden.
 * 다 끝내면 완료 안내 1회(complete) — 닫으면 `checklist`를 seen에 남겨 다시 보이지 않는다.
 */
export function checklistView(p: ChecklistInput): ChecklistView {
  if (!p.guide.firstRunDone || p.guide.seen.includes("checklist")) return { kind: "hidden" };
  const done = checklistDone(p);
  const next = CHECKLIST_STEPS.find((s) => !done[s]);
  if (!next) return { kind: "complete" };
  return { kind: "steps", done, count: CHECKLIST_STEPS.filter((s) => done[s]).length, next };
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
