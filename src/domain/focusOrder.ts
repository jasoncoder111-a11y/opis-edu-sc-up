/**
 * 학습자 노형·발전소 선택(plantFocus)에 따른 우선 순서 (T3.18, docs/13 5.3절·Q4). 순수 함수.
 * 선택은 보이는 범위를 좁히지 않고 순서만 바꾼다. 홈 오늘의 사건은 주 7일 중 2일 다른 노형,
 * 발전소를 고르면 그 주 하루는 내 발전소 사건. 3분 도전은 재정렬만.
 */
import { dateHash, eventOfTheDay, type OpisEvent } from "./event";
import { plantChoices, resolveUnit, type PlantChoice } from "./plant";
import { focusReactor, type PlantFocus } from "./plantFocus";

/** 0 = 내 발전소, 1 = 같은 노형(내 노형), 2 = 다른 노형·기준표에 없는 호기 */
export type FocusTier = 0 | 1 | 2;

/** 호기 이름 → 우선 단계. 선택 안 함(또는 기준표에서 노형을 못 찾음)이면 null */
export function focusMatcher(
  focus: PlantFocus,
  choices: readonly PlantChoice[] = plantChoices(),
): ((unit: string) => FocusTier) | null {
  const reactor = focusReactor(focus, choices);
  if (!focus || !reactor) return null;
  const mine = focus.kind === "plant" ? new Set(choices.find((c) => c.key === focus.key)?.units ?? []) : new Set<string>();
  return (unit) => {
    const hit = resolveUnit(unit);
    if (!hit) return 2;
    if (mine.has(hit.unit.name)) return 0;
    return hit.unit.reactor === reactor ? 1 : 2;
  };
}

/** 내 발전소 사건인지 (사건 상세 "내 발전소 사건" 배지). 발전소를 골랐을 때만 true가 될 수 있다 */
export function isMyPlantEvent(unit: string, focus: PlantFocus): boolean {
  return focusMatcher(focus)?.(unit) === 0;
}

function mondayOf(date: string): { monday: string; dayIndex: number } {
  const d = new Date(`${date}T00:00:00Z`);
  const dayIndex = (d.getUTCDay() + 6) % 7; // 0=월 … 6=일
  d.setUTCDate(d.getUTCDate() - dayIndex);
  return { monday: d.toISOString().slice(0, 10), dayIndex };
}

export type WeekDayKind = "focus" | "other" | "plant";

/**
 * 그 날짜가 그 주(월~일)에서 어떤 날인지. 주 시작일 해시로 "다른 노형" 2일과 "내 발전소" 1일을 정한다
 * (서로 겹치지 않음). 같은 날짜는 언제나 같은 결과.
 */
export function weekDayKind(date: string): WeekDayKind {
  const { monday, dayIndex } = mondayOf(date);
  const h = dateHash(monday);
  const a = h % 7;
  const b = (a + 1 + ((h >>> 3) % 6)) % 7;
  const rest = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== a && d !== b);
  const plantDay = rest[(h >>> 7) % rest.length];
  if (dayIndex === a || dayIndex === b) return "other";
  return dayIndex === plantDay ? "plant" : "focus";
}

export interface TodaysEventPick {
  event: OpisEvent | undefined;
  /** default = 선택 안 함·내 노형 후보 없음(기존 규칙), other = "다른 노형 사건" 표시 */
  kind: "default" | "focus" | "plant" | "other";
  /** 노형을 골랐는데 후보 중 내 노형 사건이 없다 → "내 노형 시나리오는 준비 중이에요" */
  focusEmpty: boolean;
}

/**
 * 홈 오늘의 사건 (docs/13 5.3절). pool = 후보(시나리오가 있는 사건, 없으면 전체 — 화면이 정한다).
 * - 선택 안 함: `eventOfTheDay(pool, date)` 그대로
 * - 선택: 내 노형 사건에서 고르고, 주 2일은 다른 노형 사건에서(없으면 내 노형), 발전소를 골랐으면
 *   그 주 하루는 내 발전소 사건에서(없으면 내 노형)
 * - 내 노형 사건이 없으면 기존 규칙 + focusEmpty
 */
export function pickTodaysEvent(pool: OpisEvent[], date: string, focus: PlantFocus): TodaysEventPick {
  const tierOf = focusMatcher(focus);
  if (!tierOf) return { event: eventOfTheDay(pool, date), kind: "default", focusEmpty: false };
  const tiers = pool.map((e) => ({ e, t: tierOf(e.unit) }));
  const mine = tiers.filter((x) => x.t <= 1).map((x) => x.e);
  if (mine.length === 0) return { event: eventOfTheDay(pool, date), kind: "default", focusEmpty: true };
  const day = weekDayKind(date);
  const others = tiers.filter((x) => x.t === 2).map((x) => x.e);
  if (day === "other" && others.length > 0) return { event: eventOfTheDay(others, date), kind: "other", focusEmpty: false };
  const myPlant = tiers.filter((x) => x.t === 0).map((x) => x.e);
  if (day === "plant" && myPlant.length > 0) return { event: eventOfTheDay(myPlant, date), kind: "plant", focusEmpty: false };
  return { event: eventOfTheDay(mine, date), kind: "focus", focusEmpty: false };
}
