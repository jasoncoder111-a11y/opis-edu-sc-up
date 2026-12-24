/**
 * 시즌·시즌 진행도 (T5.4) + 주간 보스 시나리오 (T5.5). 순수 함수만 둔다.
 * 03_PRD F-GAM-06(희소성, 놓쳐도 재오픈)·F-GAM-09(분기 시즌 진행도), 05_UXUI 6절.
 *
 * DB를 쓰지 않는다 (seasons·season_progress 표는 나중 정규화용으로 남겨 둔다).
 * - 시즌 = 분기(3개월). 시즌 1 · 겨울이 2026-12-01에 시작하고 겨울·봄·여름·가을 순으로 돈다.
 * - 시즌 진행도 = 이번 시즌 기간에 새로 모은 사건 카드 수 (진도 스냅샷 collection의 acquiredAt).
 *   목표는 SEASON_GOAL이되, 시즌 시작 때 아직 모으지 않은 (지금 풀 수 있는) 사건 수를 넘지 않는다.
 * - 보스 = 한 주(월~일)에 하나. 목요일 0시(서울)에 열려 일요일까지. 그 전에는 잠금 + 오픈일만.
 *   시즌마다 순서(회전)를 정하고, 지난 시즌에 보스였지만 그 시즌이 끝날 때까지 카드를 모으지 못한
 *   시나리오를 다음 시즌 맨 앞에 둔다 → "놓쳐도 다음 시즌에 다시 열려요".
 *   추가 XP·보상은 없다 (희소성은 "이번 주 보스"라는 틀만).
 *
 * 날짜는 Asia/Seoul 기준 YYYY-MM-DD.
 */
import type { CardRarity } from "../event";
import type { Scenario } from "../scenario";
import { addDays, seoulDate, weekStart } from "./daily";
import { daysBetween } from "./streak";

// ── 시즌 ─────────────────────────────────────────────────────────────

/** 시즌 1 시작일 (겨울: 12~2월) */
export const SEASON_EPOCH = "2026-12-01";
export const SEASON_NAMES = ["겨울", "봄", "여름", "가을"] as const;
/** 시즌 진행도 목표 사건 수 (지금 모을 수 있는 사건이 더 적으면 그 수) */
export const SEASON_GOAL = 25;
/** 시즌 종료 카운트다운은 이 날수부터만 보인다 (05_UXUI 6절) */
export const SEASON_COUNTDOWN_DAYS = 3;

export interface Season {
  /** 1부터 */
  number: number;
  name: (typeof SEASON_NAMES)[number];
  /** "시즌 1 · 겨울" */
  label: string;
  startsOn: string;
  endsOn: string;
}

function monthStart(year: number, month0: number): string {
  const y = year + Math.floor(month0 / 12);
  const m = ((month0 % 12) + 12) % 12;
  return `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

/** n번째 시즌 (1부터) */
export function seasonByNumber(n: number): Season {
  const y0 = Number(SEASON_EPOCH.slice(0, 4));
  const m0 = Number(SEASON_EPOCH.slice(5, 7)) - 1;
  const startMonth = m0 + 3 * (n - 1);
  const startsOn = monthStart(y0, startMonth);
  const endsOn = addDays(monthStart(y0, startMonth + 3), -1);
  const name = SEASON_NAMES[(n - 1) % SEASON_NAMES.length];
  return { number: n, name, label: `시즌 ${n} · ${name}`, startsOn, endsOn };
}

/** 그 날짜가 속한 시즌. 시즌 1 전이면 null */
export function seasonOf(date: string): Season | null {
  if (date < SEASON_EPOCH) return null;
  const months =
    (Number(date.slice(0, 4)) - Number(SEASON_EPOCH.slice(0, 4))) * 12 +
    (Number(date.slice(5, 7)) - Number(SEASON_EPOCH.slice(5, 7)));
  return seasonByNumber(Math.floor(months / 3) + 1);
}

/** 종료 카운트다운 문구 ("D-3"~"D-day"). 종료 SEASON_COUNTDOWN_DAYS일 전보다 이르면 null */
export function seasonCountdown(season: Season, today: string): string | null {
  const left = daysBetween(today, season.endsOn);
  if (left < 0 || left > SEASON_COUNTDOWN_DAYS) return null;
  return left === 0 ? "D-day" : `D-${left}`;
}

// ── 시즌 진행도 ──────────────────────────────────────────────────────

type Collection = Readonly<Record<string, { rarity: CardRarity; acquiredAt: string }>>;

/** 카드를 모은 서울 날짜. 시각이 깨져 있으면 null */
function acquiredDate(c: { acquiredAt: string } | undefined): string | null {
  if (!c) return null;
  const t = Date.parse(c.acquiredAt);
  return Number.isNaN(t) ? null : seoulDate(new Date(t));
}

/** 그 날짜 전에 이미 모은 사건인지 (날짜가 깨진 카드는 이미 모은 것으로 본다) */
function collectedBefore(collection: Collection, eventId: string, date: string): boolean {
  const c = collection[eventId];
  if (!c) return false;
  const d = acquiredDate(c);
  return d === null || d < date;
}

export interface SeasonProgress {
  season: Season;
  /** 이번 시즌 기간에 새로 모은 사건 카드 수 */
  done: number;
  /** min(SEASON_GOAL, 시즌 시작 때 아직 모으지 않은 풀 수 있는 사건 수). 0이면 모을 사건이 아직 없음 */
  goal: number;
  /** 종료 D-3부터만 */
  countdown: string | null;
}

export function seasonProgress(input: {
  today: string;
  collection: Collection;
  /** 학습자가 지금 풀 수 있는 시나리오의 사건 id */
  eventIds: readonly string[];
}): SeasonProgress | null {
  const season = seasonOf(input.today);
  if (!season) return null;
  const done = Object.values(input.collection).filter((c) => {
    const d = acquiredDate(c);
    return d !== null && d >= season.startsOn && d <= season.endsOn;
  }).length;
  const collectible = new Set(input.eventIds.filter((id) => !collectedBefore(input.collection, id, season.startsOn)));
  return {
    season,
    done,
    goal: Math.min(SEASON_GOAL, collectible.size),
    countdown: seasonCountdown(season, input.today),
  };
}

// ── 주간 보스 ────────────────────────────────────────────────────────

/** 보스가 열리는 요일 (월요일 + 3 = 목요일) */
export const BOSS_OPEN_OFFSET = 3;

export interface BossWeek {
  /** 월요일 */
  weekStart: string;
  /** 여는 날 (목요일) */
  opensOn: string;
  /** 닫는 날 (일요일) */
  endsOn: string;
  /** 여는 날이 속한 시즌 */
  season: Season;
  /** 시즌 안에서 몇 번째 보스 주인지 (0부터) */
  index: number;
}

/** 시즌 첫 보스 여는 날 (시즌 시작일 이후 첫 목요일) */
function firstOpenDay(season: Season): string {
  const open = addDays(weekStart(season.startsOn), BOSS_OPEN_OFFSET);
  return open < season.startsOn ? addDays(open, 7) : open;
}

/** 시즌의 보스 주 수 (시즌 안에 든 목요일 수) */
export function bossWeeksIn(season: Season): number {
  return Math.floor(daysBetween(firstOpenDay(season), season.endsOn) / 7) + 1;
}

/** 그 날짜가 속한 보스 주. 여는 날이 시즌 1 전이면 null */
export function bossWeek(today: string): BossWeek | null {
  const monday = weekStart(today);
  const opensOn = addDays(monday, BOSS_OPEN_OFFSET);
  const season = seasonOf(opensOn);
  if (!season) return null;
  return {
    weekStart: monday,
    opensOn,
    endsOn: addDays(monday, 6),
    season,
    index: daysBetween(firstOpenDay(season), opensOn) / 7,
  };
}

/**
 * 보스 후보: 학습자가 볼 수 있는 게시 시나리오만. 로컬 모드(서버 없음)에서는 저장소 예시를 쓴다.
 */
export function bossPool(scenarios: readonly Scenario[], mode: "supabase" | "local"): Scenario[] {
  return mode === "local" ? [...scenarios] : scenarios.filter((s) => !s.isSample && s.status === "published");
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

type BossCandidate = Pick<Scenario, "id" | "eventId">;

/**
 * 시즌의 보스 순서. 시즌 1부터 차례로 계산한다.
 * 맨 앞 = 지난 시즌 보스 중 이 시즌 시작 때까지 카드를 모으지 못한 것 (지난 시즌 순서대로),
 * 그다음 = 시즌 시작 때 아직 모으지 않은 사건의 시나리오 (id 해시 순, 시즌과 무관하게 고정).
 * 모두 모았으면 전체 시나리오를 같은 순서로 (다시 풀기).
 */
export function bossRotation<T extends BossCandidate>(season: Season, pool: readonly T[], collection: Collection): T[] {
  const ordered = [...pool].sort((a, b) => hash(a.id) - hash(b.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  let missed: T[] = [];
  for (let n = 1; ; n++) {
    const s = seasonByNumber(n);
    const isNew = (c: T) => !collectedBefore(collection, c.eventId, s.startsOn);
    const front = missed.filter(isNew);
    const frontIds = new Set(front.map((c) => c.id));
    const rest = ordered.filter((c) => isNew(c) && !frontIds.has(c.id));
    const rotation = front.length + rest.length > 0 ? [...front, ...rest] : ordered;
    if (n >= season.number || rotation.length === 0) return rotation;
    const weeks = bossWeeksIn(s);
    const bosses: T[] = [];
    for (let k = 0; k < weeks; k++) {
      const b = rotation[k % rotation.length];
      if (!bosses.includes(b)) bosses.push(b);
    }
    missed = bosses;
  }
}

export interface WeeklyBoss {
  week: BossWeek;
  scenario: Scenario;
  /** 여는 날 전이면 잠금 (제목도 보이지 않는다) */
  locked: boolean;
  /** 이미 풀어 본 시나리오인지 */
  completed: boolean;
}

/** 이번 주 보스. 후보가 없거나 시즌 1 전이면 null */
export function weeklyBoss(input: {
  today: string;
  pool: readonly Scenario[];
  collection: Collection;
  completedScenarios: readonly string[];
}): WeeklyBoss | null {
  const week = bossWeek(input.today);
  if (!week || input.pool.length === 0) return null;
  const rotation = bossRotation(week.season, input.pool, input.collection);
  const scenario = rotation[week.index % rotation.length];
  return {
    week,
    scenario,
    locked: input.today < week.opensOn,
    completed: input.completedScenarios.includes(scenario.id),
  };
}

/** "12월 17일(목)" */
export function formatOpenDay(date: string): string {
  const dow = "일월화수목금토"[new Date(`${date}T00:00:00Z`).getUTCDay()];
  return `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일(${dow})`;
}
