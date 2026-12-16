/**
 * 학습자의 "내 노형 또는 내 발전소" 선택 (F-USR-06, docs/13 5.2절). 순수 함수.
 * 노형 또는 발전소 중 하나만 고르고, 기본은 선택 안 함(null). 키는 발전소 기준표(plant.ts)에 있어야 한다.
 */
import { REACTORS, plantChoices, resolveUnit, type PlantChoice, type ReactorKey } from "./plant";

export type PlantFocus =
  | { kind: "reactor"; key: ReactorKey }
  /** key = plantChoices()의 key (예 "hanbit-2") */
  | { kind: "plant"; key: string }
  | null;

/** 노형 카드 아래 한 줄: 그 노형의 운영 중 호기 (docs/13 4.5절) */
export const REACTOR_UNITS: Record<ReactorKey, string> = {
  wh: "고리2~4·한빛1·2",
  framatome: "한울1·2",
  opr1000: "한빛3~6·한울3~6·신고리1·2·신월성1·2",
  apr1400: "새울1~3·신한울1·2",
  candu: "월성2~4",
};

/**
 * 저장소에서 읽은 값을 검사한다. 모양이 틀리거나 기준표에 없는 키(옛 기록·발전소 표 변경)면 null.
 * 앱이 멈추지 않고 "선택 안 함"으로 돌아간다.
 */
export function normalizePlantFocus(raw: unknown, choices: readonly PlantChoice[] = plantChoices()): PlantFocus {
  if (!raw || typeof raw !== "object") return null;
  const { kind, key } = raw as { kind?: unknown; key?: unknown };
  if (typeof key !== "string") return null;
  if (kind === "reactor") {
    const r = REACTORS.find((x) => x.key === key);
    return r ? { kind: "reactor", key: r.key } : null;
  }
  if (kind === "plant") return choices.some((c) => c.key === key) ? { kind: "plant", key } : null;
  return null;
}

export function reactorLabel(key: ReactorKey): string {
  return REACTORS.find((r) => r.key === key)?.label ?? key;
}

/** 선택의 노형. 발전소를 고르면 그 선택지의 노형을 따른다 (같은 선택지 안 호기는 설계가 같다, docs/13 4.1절) */
export function focusReactor(focus: PlantFocus, choices: readonly PlantChoice[] = plantChoices()): ReactorKey | null {
  if (!focus) return null;
  if (focus.kind === "reactor") return focus.key;
  return choices.find((c) => c.key === focus.key)?.reactor ?? null;
}

/** 화면 표시: 고른 값 이름과 (발전소면) 노형·상태 라벨(계속운전 대기 등). 선택 안 함이면 null */
export function describePlantFocus(
  focus: PlantFocus,
  choices: readonly PlantChoice[] = plantChoices(),
): { label: string; sub: string | null } | null {
  if (!focus) return null;
  if (focus.kind === "reactor") return { label: reactorLabel(focus.key), sub: null };
  const c = choices.find((x) => x.key === focus.key);
  return c ? { label: c.label, sub: c.statusLabel ? `${reactorLabel(c.reactor)} · ${c.statusLabel}` : reactorLabel(c.reactor) } : null;
}

/** 공개 사건이 있는 발전소 선택지 키 (사건 호기 이름 → 기준표 호기). 없는 곳은 고른 뒤 "같은 노형 사건" 안내 */
export function choicesWithEvents(
  eventUnits: readonly string[],
  choices: readonly PlantChoice[] = plantChoices(),
): Set<string> {
  const names = new Set(eventUnits.flatMap((u) => resolveUnit(u)?.unit.name ?? []));
  return new Set(choices.filter((c) => c.units.some((u) => names.has(u))).map((c) => c.key));
}
