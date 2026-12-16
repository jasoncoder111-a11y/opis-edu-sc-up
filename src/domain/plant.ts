/**
 * 발전소 기준표 (한수원 본부 → 발전소 → 호기)와 호기 이름 해석. 순수 데이터 + 순수 함수.
 * 값의 출처·확인 상태는 docs/13_노형별학습_구현계획.md 4절 표에 둔다 (여기에는 URL을 적지 않는다).
 * 노형 외 기본 정보(설비용량·운영허가일·루프 수)는 OPIS 국내 원전 운영 현황(12-16 조회)을 1순위로 따른다.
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

/**
 * 호기 상태 (12-16 결정 K3·K6, docs/13 4.4절).
 * - continued_operation_pending: 설계수명이 끝나 멈춘 채 계속운전 허가·재가동을 기다림 (영구정지 결정 없음)
 * - planned: 운영허가를 받고 시운전 중, 상업운전 전 (가동 예정)
 */
export type UnitStatus = "operating" | "continued_operation_pending" | "planned" | "permanent_shutdown";

export const UNIT_STATUS_LABEL: Readonly<Record<UnitStatus, string>> = {
  operating: "운영",
  continued_operation_pending: "계속운전 대기",
  planned: "가동 예정",
  permanent_shutdown: "영구정지",
};

export function unitStatusLabel(status: UnitStatus): string {
  return UNIT_STATUS_LABEL[status];
}

/** 학습자 선택지에 넣는 상태: 영구정지만 뺀다 (계속운전 대기·가동 예정은 라벨을 붙여 남긴다) */
export function isSelectableStatus(status: UnitStatus): boolean {
  return status !== "permanent_shutdown";
}
export type UnitField = "plant" | "loops" | "capacityMwe" | "licenseDate" | "status";

export interface UnitInfo {
  /** index.csv `호기` 값과 같은 이름 */
  name: string;
  reactor: ReactorKey;
  /** 냉각재 루프 수 (OPIS 원전 상세정보, 없으면 원문 원자로형 칸). 가압중수로는 경수로 루프와 뜻이 달라 null */
  loops: number | null;
  /** OPIS 국내 원전 운영 현황 "총용량" (MWe) */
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
const pending = "continued_operation_pending" as const;

export const PLANTS: readonly PlantInfo[] = [
  {
    id: "kori-1", hq: "kori", label: "고리 1발전소",
    units: [
      { name: "고리1호기", reactor: "wh", loops: 2, capacityMwe: 608, licenseDate: "1972-05-31", status: "permanent_shutdown", unconfirmed: ["licenseDate"] },
      { name: "고리2호기", reactor: "wh", loops: 2, capacityMwe: 676, licenseDate: "1983-08-10", status: op },
    ],
  },
  {
    id: "kori-2", hq: "kori", label: "고리 2발전소",
    units: [
      { name: "고리3호기", reactor: "wh", loops: 3, capacityMwe: 1042, licenseDate: "1984-09-29", status: pending },
      { name: "고리4호기", reactor: "wh", loops: 3, capacityMwe: 1041, licenseDate: "1985-08-07", status: pending },
    ],
  },
  {
    id: "kori-3", hq: "kori", label: "고리 3발전소",
    units: [
      { name: "신고리1호기", reactor: "opr1000", loops: 2, capacityMwe: 1049, licenseDate: "2010-05-19", status: op },
      { name: "신고리2호기", reactor: "opr1000", loops: 2, capacityMwe: 1046, licenseDate: "2011-12-02", status: op },
    ],
  },
  {
    id: "saeul-1", hq: "saeul", label: "새울 1발전소",
    units: [
      { name: "새울1호기", reactor: "apr1400", loops: 2, capacityMwe: 1400, licenseDate: "2015-10-30", status: op, formerNames: ["신고리3호기"], unconfirmed: ["plant"] },
      { name: "새울2호기", reactor: "apr1400", loops: 2, capacityMwe: 1400, licenseDate: "2019-02-01", status: op, formerNames: ["신고리4호기"], unconfirmed: ["plant"] },
    ],
  },
  {
    id: "saeul-2", hq: "saeul", label: "새울 2발전소",
    units: [
      { name: "새울3호기", reactor: "apr1400", loops: 2, capacityMwe: 1400, licenseDate: "2025-12-30", status: "planned", formerNames: ["신고리5호기"] },
    ],
  },
  {
    id: "hanbit-1", hq: "hanbit", label: "한빛 1발전소",
    units: [
      { name: "한빛1호기", reactor: "wh", loops: 3, capacityMwe: 1000, licenseDate: "1985-12-23", status: pending },
      { name: "한빛2호기", reactor: "wh", loops: 3, capacityMwe: 993, licenseDate: "1986-09-12", status: pending },
    ],
  },
  {
    id: "hanbit-2", hq: "hanbit", label: "한빛 2발전소",
    units: [
      { name: "한빛3호기", reactor: "opr1000", loops: 2, capacityMwe: 1050, licenseDate: "1994-09-09", status: op },
      { name: "한빛4호기", reactor: "opr1000", loops: 2, capacityMwe: 1049, licenseDate: "1995-06-02", status: op },
    ],
  },
  {
    id: "hanbit-3", hq: "hanbit", label: "한빛 3발전소",
    units: [
      { name: "한빛5호기", reactor: "opr1000", loops: 2, capacityMwe: 1053, licenseDate: "2001-10-24", status: op, unconfirmed: ["plant"] },
      { name: "한빛6호기", reactor: "opr1000", loops: 2, capacityMwe: 1052, licenseDate: "2002-07-31", status: op, unconfirmed: ["plant"] },
    ],
  },
  {
    id: "hanul-1", hq: "hanul", label: "한울 1발전소",
    units: [
      { name: "한울1호기", reactor: "framatome", loops: 3, capacityMwe: 1003, licenseDate: "1987-12-23", status: op },
      { name: "한울2호기", reactor: "framatome", loops: 3, capacityMwe: 1008, licenseDate: "1988-12-29", status: op },
    ],
  },
  {
    id: "hanul-2", hq: "hanul", label: "한울 2발전소",
    units: [
      { name: "한울3호기", reactor: "opr1000", loops: 2, capacityMwe: 1050, licenseDate: "1997-11-08", status: op },
      { name: "한울4호기", reactor: "opr1000", loops: 2, capacityMwe: 1053, licenseDate: "1998-10-29", status: op },
    ],
  },
  {
    id: "hanul-3", hq: "hanul", label: "한울 3발전소",
    units: [
      { name: "한울5호기", reactor: "opr1000", loops: 2, capacityMwe: 1051, licenseDate: "2003-10-20", status: op },
      { name: "한울6호기", reactor: "opr1000", loops: 2, capacityMwe: 1051, licenseDate: "2004-11-12", status: op },
    ],
  },
  {
    id: "shinhanul-1", hq: "hanul", label: "신한울 1발전소",
    units: [
      { name: "신한울1호기", reactor: "apr1400", loops: 2, capacityMwe: 1400, licenseDate: "2021-07-09", status: op, unconfirmed: ["plant"] },
      { name: "신한울2호기", reactor: "apr1400", loops: 2, capacityMwe: 1455, licenseDate: "2023-09-07", status: op, unconfirmed: ["plant"] },
    ],
  },
  {
    id: "wolseong-1", hq: "wolseong", label: "월성 1발전소",
    units: [
      { name: "월성1호기", reactor: "candu", loops: null, capacityMwe: 685, licenseDate: "1978-02-15", status: "permanent_shutdown", unconfirmed: ["licenseDate"] },
      { name: "월성2호기", reactor: "candu", loops: null, capacityMwe: 675, licenseDate: "1996-11-02", status: pending },
    ],
  },
  {
    id: "wolseong-2", hq: "wolseong", label: "월성 2발전소",
    units: [
      { name: "월성3호기", reactor: "candu", loops: null, capacityMwe: 688, licenseDate: "1997-12-30", status: op },
      { name: "월성4호기", reactor: "candu", loops: null, capacityMwe: 691, licenseDate: "1999-02-08", status: op },
    ],
  },
  {
    id: "wolseong-3", hq: "wolseong", label: "월성 3발전소",
    units: [
      { name: "신월성1호기", reactor: "opr1000", loops: 2, capacityMwe: 1045, licenseDate: "2011-12-02", status: op },
      { name: "신월성2호기", reactor: "opr1000", loops: 2, capacityMwe: 1000, licenseDate: "2014-11-14", status: op },
    ],
  },
];

export interface ResolvedUnit {
  unit: UnitInfo;
  plant: PlantInfo;
}

/**
 * "한빛 5호기", "고리원전 4호기", "신고리3호기"(옛 이름)도 같은 호기로 본다.
 * 여러 호기 공동 사건(수집기가 쉼표를 전각으로 바꾼 "한울1，한울2"·"고리3，4호기")은 첫 호기(대표 호기)로 본다 — 같은 발전소 호기라 노형·발전소가 같다
 */
export function normalizeUnitName(raw: string): string {
  const name = raw.replace(/\s+/g, "").replace(/(원전|원자력발전소|원자력)(?=\d)/, "");
  const [first, ...rest] = name.split(/[，,]/);
  if (rest.length === 0) return name;
  return /호기$/.test(first) ? first : `${first}호기`;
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

/** 호기 이름 접두어 → 본부. 긴 이름을 먼저 본다 (신고리 ⊃ 고리, 신한울 ⊃ 한울, 신월성 ⊃ 월성) */
const NAME_PREFIXES: readonly { prefix: string; hq: HqKey; newSite: boolean }[] = [
  { prefix: "신고리", hq: "kori", newSite: true },
  { prefix: "새울", hq: "saeul", newSite: true },
  { prefix: "고리", hq: "kori", newSite: false },
  { prefix: "한빛", hq: "hanbit", newSite: false },
  { prefix: "신한울", hq: "hanul", newSite: true },
  { prefix: "한울", hq: "hanul", newSite: false },
  { prefix: "신월성", hq: "wolseong", newSite: true },
  { prefix: "월성", hq: "wolseong", newSite: false },
];

export interface ParsedUnitName {
  /** 접두어로 본 본부. 모르는 이름이면 null */
  hq: HqKey | null;
  /** 신고리·새울·신한울·신월성처럼 새 부지 */
  newSite: boolean;
  unitNo: number | null;
  /** 기준표에 있는 호기면 그 노형, 없으면 null */
  reactor: ReactorKey | null;
}

/** 호기 이름을 접두어·번호로 나눈다. 기준표에 없는 이름(예: 새울4호기)도 본부·번호는 읽는다 (도감 그림 등) */
export function parseUnitName(raw: string): ParsedUnitName {
  const name = normalizeUnitName(raw);
  const hit = NAME_PREFIXES.find((p) => name.startsWith(p.prefix));
  const m = /(\d+)\s*호기/.exec(name);
  return {
    hq: hit?.hq ?? null,
    newSite: hit?.newSite ?? false,
    unitNo: m ? Number(m[1]) : null,
    reactor: reactorOf(name),
  };
}

/** 학습자가 고를 수 있는 발전소 선택지 (영구정지 호기만 뺀다). 같은 발전소 안에서 호기별 설계(노형·루프)가 다를 때만 호기 묶음으로 나눈다 */
export interface PlantChoice {
  /** 발전소 id. 나눈 경우 `<발전소 id>:<호기 이름들>` */
  key: string;
  plantId: string;
  hq: HqKey;
  label: string;
  reactor: ReactorKey;
  units: readonly string[];
  /** 운영 중이 아닌 호기가 있을 때 붙이는 상태 라벨. 예: "계속운전 대기", "가동 예정", "1호기 계속운전 대기" */
  statusLabel?: string;
}

function shortUnitNo(name: string): string {
  return name.replace(/^\D+/, "").replace(/호기$/, "");
}

function choiceStatusLabel(units: readonly UnitInfo[]): string | undefined {
  const others = units.filter((u) => u.status !== "operating");
  if (others.length === 0) return undefined;
  if (others.length === units.length && new Set(others.map((u) => u.status)).size === 1) {
    return unitStatusLabel(others[0].status);
  }
  return others.map((u) => `${shortUnitNo(u.name)}호기 ${unitStatusLabel(u.status)}`).join(", ");
}

function designKey(u: UnitInfo): string {
  return `${u.reactor}/${u.loops ?? "?"}`;
}

function withStatus(choice: PlantChoice, units: readonly UnitInfo[]): PlantChoice {
  const statusLabel = choiceStatusLabel(units);
  return statusLabel ? { ...choice, statusLabel } : choice;
}

export function plantChoices(plants: readonly PlantInfo[] = PLANTS): PlantChoice[] {
  return plants.flatMap((plant) => {
    const selectable = plant.units.filter((u) => isSelectableStatus(u.status));
    if (selectable.length === 0) return [];
    // 루프를 모르는 호기(null)는 같은 노형의 다른 호기와 다르다고 보지 않는다
    const known = new Set(selectable.filter((u) => u.loops !== null).map(designKey));
    const reactors = new Set(selectable.map((u) => u.reactor));
    if (reactors.size === 1 && known.size <= 1) {
      return [withStatus({ key: plant.id, plantId: plant.id, hq: plant.hq, label: plant.label, reactor: selectable[0].reactor, units: selectable.map((u) => u.name) }, selectable)];
    }
    const groups = new Map<string, UnitInfo[]>();
    for (const u of selectable) groups.set(designKey(u), [...(groups.get(designKey(u)) ?? []), u]);
    return [...groups.values()].map((us) => {
      const names = us.map((u) => u.name);
      return withStatus({
        key: `${plant.id}:${names.join(",")}`,
        plantId: plant.id,
        hq: plant.hq,
        label: `${plant.label} · ${names.map(shortUnitNo).join("·")}호기`,
        reactor: us[0].reactor,
        units: names,
      }, us);
    });
  });
}
