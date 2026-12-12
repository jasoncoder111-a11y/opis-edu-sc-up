/**
 * 레벨 (03_PRD F-GAM-01). 누적 XP만으로 정해지는 순수 함수.
 * 단계: 견습 → 숙련 → 전문가 (각 1~3) → 마스터.
 * 첫 시나리오 하나(완료 50 + 최선 선택 20×n, 최선 2개 이상)로 견습 2, 세 개쯤이면 견습 3에 닿도록 초반 간격을 좁게 잡았다.
 * 수치는 초기값이며 파일럿 후 조정한다 (xp.ts와 같은 원칙).
 */
export type LevelStage = "견습" | "숙련" | "전문가" | "마스터";

interface LevelDef {
  stage: LevelStage;
  sub: number | null; // 단계 안 세부 단계 (마스터는 없음)
  minXp: number;
}

export const LEVELS: readonly LevelDef[] = [
  { stage: "견습", sub: 1, minXp: 0 },
  { stage: "견습", sub: 2, minXp: 80 },
  { stage: "견습", sub: 3, minXp: 200 },
  { stage: "숙련", sub: 1, minXp: 400 },
  { stage: "숙련", sub: 2, minXp: 650 },
  { stage: "숙련", sub: 3, minXp: 950 },
  { stage: "전문가", sub: 1, minXp: 1300 },
  { stage: "전문가", sub: 2, minXp: 1750 },
  { stage: "전문가", sub: 3, minXp: 2300 },
  { stage: "마스터", sub: null, minXp: 3000 },
];

export interface LevelInfo {
  /** 1부터 시작하는 전체 레벨 번호 */
  level: number;
  stage: LevelStage;
  sub: number | null;
  /** 화면 표시 이름 ("견습 2", "마스터") */
  name: string;
  xp: number;
  /** 이번 레벨 시작 XP */
  floorXp: number;
  /** 다음 레벨 시작 XP (최고 레벨이면 null) */
  nextXp: number | null;
  nextName: string | null;
  /** 다음 레벨까지 남은 XP (최고 레벨이면 0) */
  toNext: number;
  /** 이번 레벨 안 진행률 0~1 (최고 레벨이면 1) */
  progress: number;
}

function nameOf(d: LevelDef): string {
  return d.sub === null ? d.stage : `${d.stage} ${d.sub}`;
}

export function levelFor(rawXp: number): LevelInfo {
  const xp = Number.isFinite(rawXp) ? Math.max(0, Math.floor(rawXp)) : 0;
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].minXp) i++;
  const cur = LEVELS[i];
  const next = LEVELS[i + 1];
  const span = next ? next.minXp - cur.minXp : 0;
  return {
    level: i + 1,
    stage: cur.stage,
    sub: cur.sub,
    name: nameOf(cur),
    xp,
    floorXp: cur.minXp,
    nextXp: next ? next.minXp : null,
    nextName: next ? nameOf(next) : null,
    toNext: next ? next.minXp - xp : 0,
    progress: next ? (xp - cur.minXp) / span : 1,
  };
}

/** XP가 바뀌며 레벨이 올랐으면 새 레벨 정보를, 아니면 null (완료 화면 레벨업 안내용) */
export function levelUp(prevXp: number, newXp: number): LevelInfo | null {
  const before = levelFor(prevXp);
  const after = levelFor(newXp);
  return after.level > before.level ? after : null;
}
