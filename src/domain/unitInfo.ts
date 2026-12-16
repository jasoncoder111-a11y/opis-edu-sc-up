/**
 * 사건 상세 "이 호기 정보" 카드·시뮬레이션 시작 안내의 표시 값 (T3.19, docs/13 5.4절·Q5, 05_UXUI 5.6).
 * 발전소 기준표(plant.ts)의 호기 고정 정보만 쓴다 — 사건 결과·교훈은 넣지 않는다(사후편향).
 * 순수 함수.
 */
import { focusMatcher } from "./focusOrder";
import { HQS, REACTORS, resolveUnit, unitStatusLabel, type UnitField, type UnitInfo } from "./plant";
import type { PlantFocus } from "./plantFocus";

export const UNCONFIRMED_TEXT = "확인 중";

export interface UnitInfoRow {
  label: string;
  value: string;
}

function reactorLabel(unit: UnitInfo): string {
  return REACTORS.find((r) => r.key === unit.reactor)?.label ?? unit.reactor;
}

/** "웨스팅하우스형 · 3루프". 루프를 모르면(가압중수로 등) 노형만, 루프가 확인 전이면 "루프 확인 중" */
export function reactorWithLoops(unit: UnitInfo): string {
  const base = reactorLabel(unit);
  if (unit.unconfirmed?.includes("loops")) return `${base} · 루프 ${UNCONFIRMED_TEXT}`;
  return unit.loops === null ? base : `${base} · ${unit.loops}루프`;
}

/**
 * 호기 이름 → "이 호기 정보" 줄 목록. 기준표에 없는 호기면 null (카드를 숨긴다).
 * 확인 전(`unconfirmed`) 값은 "확인 중", 출처가 없는 값(null)은 줄을 뺀다. 상태는 운영 중이 아닐 때만.
 */
export function unitInfoRows(rawUnit: string): UnitInfoRow[] | null {
  const hit = resolveUnit(rawUnit);
  if (!hit) return null;
  const { unit, plant } = hit;
  const pending = (f: UnitField) => unit.unconfirmed?.includes(f) ?? false;
  const hq = HQS.find((h) => h.key === plant.hq)?.label ?? "";
  const rows: UnitInfoRow[] = [
    { label: "발전소", value: `${hq} · ${pending("plant") ? UNCONFIRMED_TEXT : plant.label}` },
    { label: "호기", value: unit.name },
    { label: "노형", value: reactorWithLoops(unit) },
  ];
  if (pending("capacityMwe")) rows.push({ label: "설비용량", value: UNCONFIRMED_TEXT });
  else if (unit.capacityMwe !== null) rows.push({ label: "설비용량", value: `${unit.capacityMwe.toLocaleString("ko-KR")} MWe` });
  if (pending("licenseDate")) rows.push({ label: "운영허가일", value: UNCONFIRMED_TEXT });
  else if (unit.licenseDate) rows.push({ label: "운영허가일", value: unit.licenseDate.replaceAll("-", ".") });
  if (unit.status !== "operating") {
    rows.push({ label: "상태", value: pending("status") ? UNCONFIRMED_TEXT : unitStatusLabel(unit.status) });
  }
  return rows;
}

/**
 * 시뮬레이션 시작 화면 안내 한 줄 (05_UXUI 5.6, docs/13 5.3절). 기준표에 없는 호기면 null.
 * 학습자 선택(T3.18)에 따라 뒷문장이 바뀐다: 선택 안 함·내 발전소 사건 → "내 호기와…",
 * 다른 노형 → "내 노형과…", 같은 노형·다른 발전소 → "노형이 같아도 발전소·호기마다…"
 */
export function unitBasisNote(rawUnit: string, focus: PlantFocus = null): string | null {
  const hit = resolveUnit(rawUnit);
  if (!hit) return null;
  const head = `이 사건은 ${hit.unit.name}(${reactorWithLoops(hit.unit)}) 기준이에요.`;
  const tier = focusMatcher(focus)?.(rawUnit);
  if (tier === 2) return `${head} 내 노형과 설비·절차가 다를 수 있어요.`;
  if (tier === 1) return `${head} 노형이 같아도 발전소·호기마다 설비가 다를 수 있어요.`;
  return `${head} 내 호기와 설비·절차가 다를 수 있어요.`;
}
