/**
 * 발전소 기준표 (한수원 본부 → 발전소 → 호기)와 호기 이름 해석. 순수 데이터 + 순수 함수.
 * 값의 출처·확인 상태는 docs/13_노형별학습_구현계획.md 4절 표에 둔다 (여기에는 URL을 적지 않는다).
 * `unconfirmed`에 적힌 칸은 출처가 약하거나 서로 달라 KO 확인 전이다 → 화면은 값 대신 "확인 중"으로 둔다.
 */

/** 학습자가 고르는 노형 5종 (docs/13 4.3절) */
export type ReactorKey = "wh" | "framatome" | "opr1000" | "apr1400" | "candu";

export const REACTORS: readonly { key: ReactorKey; label: string }[] = [
  { key: "wh", label: "웨스팅하우스형" },
  { key: "framatome", label: "프라마톰형" },
  { key: "opr1000", label: "OPR1000 (한국표준형)" },
  { key: "apr1400", label: "APR1400" },
  { key: "candu", label: "가압중수로 (CANDU)" },
];

export type HqKey = "kori" | "saeul" | "hanbit" | "hanul" | "wolseong";

export const HQS: readonly { key: HqKey; label: string }[] = [
  { key: "kori", label: "고리원자력본부" },
  { key: "saeul", label: "새울원자력본부" },
  { key: "hanbit", label: "한빛원자력본부" },
  { key: "hanul", label: "한울원자력본부" },
  { key: "wolseong", label: "월성원자력본부" },
];

export type UnitStatus = "operating" | "permanent_shutdown";
export type UnitField = "plant" | "loops" | "capacityMwe" | "licenseDate" | "status";

export interface UnitInfo {
  /** index.csv `호기` 값과 같은 이름 */
  name: string;
  reactor: ReactorKey;
  /** 원문 원자로형 칸의 루프 수. 원문끼리 다르거나 원문이 없으면 null */
  loops: number | null;
  /** 한수원 공개 설비용량 (MWe) */
  capacityMwe: number | null;
  /** 운영허가일 YYYY-MM-DD. 출처가 없으면 null */
  licenseDate: string | null;
  status: UnitStatus;
  /** 이전 이름 (보고서·기사에 남아 있는 이름) */
  formerNames?: readonly string[];
  /** KO 확인 전인 칸 */
  unconfirmed?: readonly UnitField[];
}

export interface PlantInfo {
  /** 예: hanbit-2 (한빛 2발전소) */
  id: string;
  hq: HqKey;
  label: string;
  units: readonly UnitInfo[];
}

const op = "operating" as const;

export const PLANTS: readonly PlantInfo[] = [
  {
    id: "kori-1", hq: "kori", label: "고리 1발전소",
    units: [
      { name: "고리1호기", reactor: "wh", loops: null, capacityMwe: 587, licenseDate: null, status: "permanent_shutdown", unconfirmed: ["plant"] },
      { name: "고리2호기", reactor: "wh", loops: 2, capacityMwe: 650, licenseDate: "1983-08-10", status: op, unconfirmed: ["plant"] },
    ],
  },
  {
    id: "kori-2", hq: "kori", label: "고리 2발전소",
    units: [
      { name: "고리3호기", reactor: "wh", loops: 3, capacityMwe: 950, licenseDate: "1984-09-29", status: op, unconfirmed: ["plant"] },
      { name: "고리4호기", reactor: "wh", loops: 3, capacityMwe: 950, licenseDate: null, status: op, unconfirmed: ["plant", "licenseDate"] },
    ],
  },
  {
    id: "kori-3", hq: "kori", label: "고리 3발전소",
    units: [
      { name: "신고리1호기", reactor: "opr1000", loops: 2, capacityMwe: 1000, licenseDate: "2010-05-19", status: op, unconfirmed: ["plant"] },
      { name: "신고리2호기", reactor: "opr1000", loops: null, capacityMwe: 1000, licenseDate: null, status: op, unconfirmed: ["plant", "licenseDate"] },
    ],
  },
  {
    id: "saeul-1", hq: "saeul", label: "새울 1발전소",
    units: [
      { name: "새울1호기", reactor: "apr1400", loops: null, capacityMwe: 1400, licenseDate: "2015-10-30", status: op, formerNames: ["신고리3호기"], unconfirmed: ["plant", "licenseDate"] },
      { name: "새울2호기", reactor: "apr1400", loops: 2, capacityMwe: 1400, licenseDate: "2019-02-01", status: op, formerNames: ["신고리4호기"], unconfirmed: ["plant"] },
    ],
  },
  {
    id: "saeul-2", hq: "saeul", label: "새울 2발전소",
    units: [
      { name: "새울3호기", reactor: "apr1400", loops: 2, capacityMwe: 1400, licenseDate: "2025-12-30", status: op, formerNames: ["신고리5호기"], unconfirmed: ["capacityMwe", "status"] },
    ],
  },
  {
    id: "hanbit-1", hq: "hanbit", label: "한빛 1발전소",
    units: [
      { name: "한빛1호기", reactor: "wh", loops: 3, capacityMwe: 950, licenseDate: "1985-12-23", status: op },
      { name: "한빛2호기", reactor: "wh", loops: 3, capacityMwe: 950, licenseDate: "1986-09-12", status: op },
    ],
  },
  {
    id: "hanbit-2", hq: "hanbit", label: "한빛 2발전소",
    units: [
      { name: "한빛3호기", reactor: "opr1000", loops: 2, capacityMwe: 1000, licenseDate: "1994-09-09", status: op, unconfirmed: ["licenseDate"] },
      { name: "한빛4호기", reactor: "opr1000", loops: 2, capacityMwe: 1000, licenseDate: "1995-06-02", status: op },
    ],
  },
  {
    id: "hanbit-3", hq: "hanbit", label: "한빛 3발전소",
    units: [
      { name: "한빛5호기", reactor: "opr1000", loops: 2, capacityMwe: 1000, licenseDate: "2001-10-24", status: op, unconfirmed: ["plant"] },
      { name: "한빛6호기", reactor: "opr1000", loops: 2, capacityMwe: 1000, licenseDate: "2002-07-31", status: op, unconfirmed: ["plant"] },
    ],
  },
  {
    id: "hanul-1", hq: "hanul", label: "한울 1발전소",
    units: [
      { name: "한울1호기", reactor: "framatome", loops: 3, capacityMwe: 950, licenseDate: "1987-12-23", status: op, unconfirmed: ["licenseDate"] },
      { name: "한울2호기", reactor: "framatome", loops: 3, capacityMwe: 950, licenseDate: "1988-12-29", status: op },
    ],
  },
  {
    id: "hanul-2", hq: "hanul", label: "한울 2발전소",
    units: [
      { name: "한울3호기", reactor: "opr1000", loops: null, capacityMwe: 1000, licenseDate: null, status: op, unconfirmed: ["licenseDate"] },
      { name: "한울4호기", reactor: "opr1000", loops: 2, capacityMwe: 1000, licenseDate: "1998-10-29", status: op },
    ],
  },
  {
    id: "hanul-3", hq: "hanul", label: "한울 3발전소",
    units: [
      { name: "한울5호기", reactor: "opr1000", loops: 2, capacityMwe: 1000, licenseDate: "2003-10-20", status: op },
      { name: "한울6호기", reactor: "opr1000", loops: 2, capacityMwe: 1000, licenseDate: "2004-11-12", status: op, unconfirmed: ["licenseDate"] },
    ],
  },
  {
    id: "shinhanul-1", hq: "hanul", label: "신한울 1발전소",
    units: [
      { name: "신한울1호기", reactor: "apr1400", loops: 2, capacityMwe: 1400, licenseDate: "2021-07-09", status: op, unconfirmed: ["plant"] },
      { name: "신한울2호기", reactor: "apr1400", loops: 2, capacityMwe: 1400, licenseDate: "2023-09-07", status: op, unconfirmed: ["plant"] },
    ],
  },
  {
    id: "wolseong-1", hq: "wolseong", label: "월성 1발전소",
    units: [
      { name: "월성1호기", reactor: "candu", loops: null, capacityMwe: 679, licenseDate: null, status: "permanent_shutdown" },
      { name: "월성2호기", reactor: "candu", loops: null, capacityMwe: 700, licenseDate: "1996-11-02", status: op },
    ],
  },
  {
    id: "wolseong-2", hq: "wolseong", label: "월성 2발전소",
    units: [
      { name: "월성3호기", reactor: "candu", loops: null, capacityMwe: 700, licenseDate: "1997-12-30", status: op },
      { name: "월성4호기", reactor: "candu", loops: null, capacityMwe: 700, licenseDate: "1999-02-08", status: op, unconfirmed: ["licenseDate"] },
    ],
  },
  {
    id: "wolseong-3", hq: "wolseong", label: "월성 3발전소",
    units: [
      { name: "신월성1호기", reactor: "opr1000", loops: null, capacityMwe: 1000, licenseDate: null, status: op, unconfirmed: ["licenseDate"] },
      { name: "신월성2호기", reactor: "opr1000", loops: 2, capacityMwe: 1000, licenseDate: "2014-11-14", status: op },
    ],
  },
];

export interface ResolvedUnit {
  unit: UnitInfo;
  plant: PlantInfo;
}

/** "한빛 5호기", "고리원전 4호기", "신고리3호기"(옛 이름)도 같은 호기로 본다 */
export function normalizeUnitName(raw: string): string {
  return raw.replace(/\s+/g, "").replace(/(원전|원자력발전소|원자력)(?=\d)/, "");
}

const BY_NAME: ReadonlyMap<string, ResolvedUnit> = new Map(
  PLANTS.flatMap((plant) =>
    plant.units.flatMap((unit) =>
      [unit.name, ...(unit.formerNames ?? [])].map((n) => [n, { unit, plant }] as const),
    ),
  ),
);

/** 호기 이름 → 호기·발전소. 표에 없으면 null (앱은 멈추지 않고 노형 없음으로 다룬다) */
export function resolveUnit(raw: string): ResolvedUnit | null {
  return BY_NAME.get(normalizeUnitName(raw)) ?? null;
}

export function reactorOf(raw: string): ReactorKey | null {
  return resolveUnit(raw)?.unit.reactor ?? null;
}

/** 학습자가 고를 수 있는 발전소 선택지. 같은 발전소 안에서 호기별 설계(노형·루프)가 다를 때만 호기 묶음으로 나눈다 */
export interface PlantChoice {
  /** 발전소 id. 나눈 경우 `<발전소 id>:<호기 이름들>` */
  key: string;
  plantId: string;
  hq: HqKey;
  label: string;
  reactor: ReactorKey;
  units: readonly string[];
}

function designKey(u: UnitInfo): string {
  return `${u.reactor}/${u.loops ?? "?"}`;
}

export function plantChoices(plants: readonly PlantInfo[] = PLANTS): PlantChoice[] {
  return plants.flatMap((plant) => {
    const operating = plant.units.filter((u) => u.status === "operating");
    if (operating.length === 0) return [];
    // 루프를 모르는 호기(null)는 같은 노형의 다른 호기와 다르다고 보지 않는다
    const known = new Set(operating.filter((u) => u.loops !== null).map(designKey));
    const reactors = new Set(operating.map((u) => u.reactor));
    if (reactors.size === 1 && known.size <= 1) {
      return [{ key: plant.id, plantId: plant.id, hq: plant.hq, label: plant.label, reactor: operating[0].reactor, units: operating.map((u) => u.name) }];
    }
    const groups = new Map<string, UnitInfo[]>();
    for (const u of operating) groups.set(designKey(u), [...(groups.get(designKey(u)) ?? []), u]);
    return [...groups.values()].map((us) => {
      const names = us.map((u) => u.name);
      return {
        key: `${plant.id}:${names.join(",")}`,
        plantId: plant.id,
        hq: plant.hq,
        label: `${plant.label} · ${names.map((n) => n.replace(/^\D+/, "").replace(/호기$/, "")).join("·")}호기`,
        reactor: us[0].reactor,
        units: names,
      };
    });
  });
}
