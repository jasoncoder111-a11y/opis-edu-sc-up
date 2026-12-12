/**
 * 원인유형 배지 (03_PRD F-GAM-02). 진도 스냅샷에서 계산만 한다 (DB에 따로 쓰지 않음).
 * - 진척 = 원인유형 태그가 붙은 장면 중 학습자가 한 번이라도 최선 선택을 한 장면 수
 *   (완료한 시나리오의 장면 − 매번 놓친 장면). 다시 풀어 짚으면 그때부터 셉니다.
 * - 등급: 브론즈 1 · 실버 3 · 골드 5 (규칙은 데이터로 정의, TRD 14 OCP)
 * code·causeTag는 TRD `badges(code, cause_tag)` 행으로 그대로 옮길 수 있는 값이다.
 */
import type { CauseTag, Scenario } from "../scenario";

/** 배지 계산에 필요한 시나리오 정보만 (클라이언트로 넘길 때 본문을 빼기 위함) */
export interface TaggedScenario {
  id: string;
  scenes: { id: string; causeTags?: CauseTag[] }[];
}

export function toTaggedScenarios(scenarios: Scenario[]): TaggedScenario[] {
  return scenarios.map((s) => ({
    id: s.id,
    scenes: s.scenes.map((sc) => (sc.causeTags ? { id: sc.id, causeTags: sc.causeTags } : { id: sc.id })),
  }));
}

export interface BadgeDef {
  code: string;
  name: string;
  causeTag: CauseTag;
}

export const BADGES: readonly BadgeDef[] = [
  { code: "procedure", name: "절차 준수", causeTag: "절차 준수" },
  { code: "oe", name: "OE 활용", causeTag: "운전경험(OE) 활용" },
  { code: "emergency", name: "비상조치", causeTag: "비상조치" },
  { code: "verification", name: "확인 수단", causeTag: "확인 수단" },
  { code: "cap", name: "CAP", causeTag: "CAP" },
];

export type BadgeTierId = "bronze" | "silver" | "gold";

export interface BadgeTierDef {
  tier: BadgeTierId;
  label: string;
  min: number;
}

export const BADGE_TIERS: readonly BadgeTierDef[] = [
  { tier: "bronze", label: "브론즈", min: 1 },
  { tier: "silver", label: "실버", min: 3 },
  { tier: "gold", label: "골드", min: 5 },
];

export const BADGE_MAX = BADGE_TIERS[BADGE_TIERS.length - 1].min;

export interface TierStatus {
  count: number;
  /** 지금 등급 (아직 없으면 null) */
  tier: BadgeTierDef | null;
  /** 다음 등급 (골드면 null) */
  next: BadgeTierDef | null;
  /** 다음 등급까지 남은 횟수 (골드면 0) */
  toNext: number;
}

export function badgeTier(rawCount: number): TierStatus {
  const count = Math.max(0, Math.floor(rawCount) || 0);
  const tier = [...BADGE_TIERS].reverse().find((t) => count >= t.min) ?? null;
  const next = BADGE_TIERS.find((t) => count < t.min) ?? null;
  return { count, tier, next, toNext: next ? next.min - count : 0 };
}

export interface LearnerRecord {
  completedScenarios: string[];
  /** `${scenarioId}:${sceneId}` — 지금까지 한 번도 최선 선택을 못 한 장면 */
  missedScenes: string[];
}

/** 원인유형별로 짚은(최선 선택) 장면 수 */
export function correctScenesByCause(
  rec: LearnerRecord,
  scenarios: TaggedScenario[],
): Map<CauseTag, number> {
  const done = new Set(rec.completedScenarios);
  const missed = new Set(rec.missedScenes);
  const counts = new Map<CauseTag, number>();
  for (const s of scenarios) {
    if (!done.has(s.id)) continue;
    for (const scene of s.scenes) {
      if (missed.has(`${s.id}:${scene.id}`)) continue;
      for (const tag of new Set(scene.causeTags ?? [])) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return counts;
}

export interface BadgeStatus extends TierStatus {
  badge: BadgeDef;
}

export function badgeStatuses(
  rec: LearnerRecord,
  scenarios: TaggedScenario[],
): BadgeStatus[] {
  const counts = correctScenesByCause(rec, scenarios);
  return BADGES.map((badge) => ({ badge, ...badgeTier(counts.get(badge.causeTag) ?? 0) }));
}
