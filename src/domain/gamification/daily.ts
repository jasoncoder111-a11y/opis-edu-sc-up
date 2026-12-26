/**
 * 하루 3분 도전 + 주간 테마 (T5.10). 순수 함수만 둔다.
 *
 * 카드는 이미 있는 콘텐츠 필드만 그대로(원문 그대로) 쓴다. 새 문장을 만들지 않는다.
 * - scene  : 재생 가능한 시나리오의 장면 하나를 다시 묻는다 (장면·선택지·해설 그대로)
 * - chain  : 시나리오 `causeChain`의 연속 구간(최대 4개)을 순서대로 맞춘다
 * - lesson : 시나리오 `lessons` 중 하나를 다른 사건 시나리오의 교훈 사이에서 고른다 (다른 사건 교훈이 있을 때만)
 * - memory : 오답 노트(mistake)의 장면을 간격 반복으로 다시 묻는다 (복습할 때가 된 노트 먼저)
 * 사건 원천 데이터(events.json)에는 원인 사슬·교훈이 없어 사건만으로는 카드를 만들지 않는다.
 *
 * 날짜는 Asia/Seoul 기준 YYYY-MM-DD (한국은 일광절약시간이 없어 UTC+9 고정).
 * 카드 구성은 (날짜, 학습자 씨앗)으로 결정적이고, 첫 응답 때 그날 목록을 고정해 저장한다.
 */
import { focusMatcher } from "../focusOrder";
import type { PlantFocus } from "../plantFocus";
import { CAUSE_TAGS, type CauseTag, type Choice, type Scenario, type Scene } from "../scenario";
import { BADGES } from "./badges";
import { daysBetween } from "./streak";

/** 하루 카드 수 (재료가 모자라면 더 적게) */
export const DAILY_SIZE = 3;
/** 원인 사슬 카드에 쓰는 최대 항목 수 (모바일에서 3분 안에 끝나도록) */
export const CHAIN_MAX = 4;
export const CHAIN_MIN = 3;
/** 교훈 카드 선택지 수 (정답 1 + 다른 사건 교훈 최대 2) */
export const LESSON_OPTIONS = 3;
/** 기억 카드 간격 반복(일). 맞히면 다음 단계, 놓치면 처음(1일)부터 */
export const REVIEW_INTERVALS = [1, 3, 7, 14, 30] as const;

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
/** 주간 테마 기준 월요일 (2024-01-01은 월요일) */
const THEME_EPOCH = "2024-01-01";

// ── 날짜 ────────────────────────────────────────────────────────────

/** 주어진 시각의 서울 날짜 (YYYY-MM-DD) */
export function seoulDate(now: Date): string {
  return new Date(now.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 그 날짜가 속한 주의 월요일 (월~일) */
export function weekStart(date: string): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0=일
  return addDays(date, -((dow + 6) % 7));
}

// ── 주간 테마 ────────────────────────────────────────────────────────

/** 테마로 도는 원인유형 (기타 제외, 배지와 같은 순서) */
export const WEEK_THEMES: readonly CauseTag[] = CAUSE_TAGS.filter((t) => t !== "기타");

export interface WeeklyTheme {
  tag: CauseTag;
  /** 화면용 짧은 이름 (배지 이름과 같다) */
  label: string;
  /** 이번 주 월요일 */
  start: string;
}

export function weeklyTheme(date: string): WeeklyTheme {
  const start = weekStart(date);
  const n = WEEK_THEMES.length;
  const idx = ((Math.floor(daysBetween(THEME_EPOCH, start) / 7) % n) + n) % n;
  const tag = WEEK_THEMES[idx];
  return { tag, label: BADGES.find((b) => b.causeTag === tag)?.name ?? tag, start };
}

// ── 결정적 난수 ──────────────────────────────────────────────────────

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 */
function rng(seed: string): () => number {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const out = [...items];
  const r = rng(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ── 저장 상태 ────────────────────────────────────────────────────────

export interface ReviewState {
  /** 0부터. REVIEW_INTERVALS 위치 */
  stage: number;
  /** 다음에 복습할 날짜 (이날부터 기억 카드 후보) */
  due: string;
}

export interface DailyDay {
  date: string;
  /** 그날 고정된 카드 id (첫 응답 때 저장) */
  cardIds: string[];
  /** 카드 id → 최선(정답)이었는지 */
  answers: Record<string, boolean>;
}

export interface ChallengeState {
  /** 학습자별 씨앗 (첫 응답 때 정한다. 없으면 "guest") */
  seed: string | null;
  day: DailyDay | null;
  /** 이번 주 테마 유형 카드를 푼 수 */
  week: { start: string; answered: number } | null;
  /** 오답 노트 id → 간격 반복 상태 */
  reviews: Record<string, ReviewState>;
}

export const emptyChallenge: ChallengeState = { seed: null, day: null, week: null, reviews: {} };

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** 저장소에서 읽은 값이 깨져 있어도 안전하게 복원 */
export function normalizeChallenge(raw: unknown): ChallengeState {
  if (!raw || typeof raw !== "object") return emptyChallenge;
  const r = raw as Partial<Record<keyof ChallengeState, unknown>>;
  const d = r.day as Partial<DailyDay> | null | undefined;
  const day: DailyDay | null =
    d && isDate(d.date) && Array.isArray(d.cardIds)
      ? {
          date: d.date,
          cardIds: d.cardIds.filter((x): x is string => typeof x === "string"),
          answers: Object.fromEntries(
            Object.entries(d.answers && typeof d.answers === "object" ? d.answers : {}).filter(
              ([, v]) => typeof v === "boolean",
            ),
          ) as Record<string, boolean>,
        }
      : null;
  const w = r.week as { start?: unknown; answered?: unknown } | null | undefined;
  const week =
    w && isDate(w.start) && typeof w.answered === "number" ? { start: w.start, answered: w.answered } : null;
  const reviews: Record<string, ReviewState> = {};
  if (r.reviews && typeof r.reviews === "object") {
    for (const [k, v] of Object.entries(r.reviews as Record<string, Partial<ReviewState>>)) {
      if (v && typeof v.stage === "number" && isDate(v.due)) reviews[k] = { stage: v.stage, due: v.due };
    }
  }
  return { seed: typeof r.seed === "string" ? r.seed : null, day, week, reviews };
}

// ── 카드 ─────────────────────────────────────────────────────────────

/** 기억 카드 재료: 오답 노트 (progress.Note와 같은 모양) */
export interface NoteRef {
  id: string;
  scenarioId: string;
  sceneId: string;
  kind: "mistake" | "memo";
  body: string;
  createdAt: string;
}

interface CardBase {
  id: string;
  scenarioId: string;
  eventId: string;
  scenarioTitle: string;
  /** 주간 테마 집계용 원인유형 (장면 카드만, 시나리오 전체 카드는 빈 목록) */
  causeTags: CauseTag[];
}

export type DailyCard =
  | (CardBase & { kind: "scene"; scene: Scene; choices: Choice[] })
  | (CardBase & { kind: "memory"; scene: Scene; choices: Choice[]; noteBody: string | null })
  | (CardBase & { kind: "chain"; answer: string[]; shuffled: string[] })
  | (CardBase & { kind: "lesson"; answer: string; options: string[] });

export type DailyCardKind = DailyCard["kind"];

const SEP = "|";

export interface DailyContext {
  scenarios: Scenario[];
  notes: NoteRef[];
}

function base(s: Scenario, id: string, causeTags: CauseTag[] = []): CardBase {
  return { id, scenarioId: s.id, eventId: s.eventId, scenarioTitle: s.title, causeTags };
}

/** 저장된 카드 id를 화면용 카드로. 콘텐츠가 사라졌으면 null. 섞는 순서는 카드 id로 결정적 */
export function resolveDailyCard(id: string, ctx: DailyContext): DailyCard | null {
  const [kind, scenarioId, a, b] = id.split(SEP);
  const s = ctx.scenarios.find((x) => x.id === scenarioId);
  if (!s) return null;
  switch (kind) {
    case "scene":
    case "memory": {
      const scene = s.scenes.find((x) => x.id === a);
      if (!scene || scene.choices.length < 2) return null;
      const common = { ...base(s, id, scene.causeTags ?? []), scene, choices: scene.choices };
      if (kind === "scene") return { kind, ...common };
      const note = ctx.notes.find((n) => n.scenarioId === s.id && n.sceneId === scene.id && n.kind === "mistake");
      return { kind, ...common, noteBody: note?.body ?? null };
    }
    case "chain": {
      const start = Number(a);
      const len = Number(b);
      const answer = s.causeChain.slice(start, start + len);
      if (!Number.isInteger(start) || len < CHAIN_MIN || answer.length !== len || new Set(answer).size !== len)
        return null;
      let shuffled = seededShuffle(answer, id);
      // 처음부터 정답 순서로 보이지 않게 한 칸 돌린다
      if (shuffled.every((x, i) => x === answer[i])) shuffled = [...shuffled.slice(1), shuffled[0]];
      return { kind, ...base(s, id), answer, shuffled };
    }
    case "lesson": {
      const answer = s.lessons[Number(a)];
      if (!answer) return null;
      const own = new Set(s.lessons);
      const distractors = (b ?? "")
        .split(",")
        .map((ref) => {
          const k = ref.lastIndexOf(":");
          const other = ctx.scenarios.find((x) => x.id === ref.slice(0, k));
          return other && other.eventId !== s.eventId ? other.lessons[Number(ref.slice(k + 1))] : undefined;
        })
        .filter((x): x is string => !!x && !own.has(x));
      const unique = [...new Set(distractors)];
      if (unique.length === 0) return null;
      return { kind, ...base(s, id), answer, options: seededShuffle([answer, ...unique], id) };
    }
    default:
      return null;
  }
}

/** 카드 응답이 최선(정답)인지. 장면 카드는 선택지 id, 사슬은 고른 순서, 교훈은 고른 문장 */
export function isCorrectAnswer(card: DailyCard, answer: string | string[]): boolean {
  switch (card.kind) {
    case "scene":
    case "memory":
      return card.choices.some((c) => c.id === answer && c.isBest);
    case "chain":
      return Array.isArray(answer) && answer.length === card.answer.length && answer.every((x, i) => x === card.answer[i]);
    case "lesson":
      return answer === card.answer;
  }
}

/** 노트를 복습할 날짜: 기록이 있으면 그 날, 없으면 노트를 쓴 다음 날 */
export function reviewDue(note: NoteRef, reviews: Record<string, ReviewState>): string {
  const saved = reviews[note.id]?.due;
  if (saved) return saved;
  const t = Date.parse(note.createdAt);
  // 쓴 시각을 모르면 바로 복습 후보로 둔다
  return Number.isNaN(t) ? "0000-01-01" : addDays(seoulDate(new Date(t)), 1);
}

/** 오늘 카드 목록을 정할 때 보는 값만 (장면 본문·선택지 내용은 보지 않는다. 선택지는 개수만 쓴다) */
export type PlanScenario = Pick<Scenario, "id" | "eventId" | "title" | "causeChain" | "lessons"> & {
  scenes: (Pick<Scene, "id" | "causeTags"> & { choices: readonly unknown[] })[];
};

/** 홈처럼 카드를 풀지 않는 화면에 보낼 재료. 본문을 빼서 전송 크기를 줄인다 (계획 결과는 원본과 같다) */
export function toPlanScenario(s: Scenario): PlanScenario {
  return {
    id: s.id,
    eventId: s.eventId,
    title: s.title,
    causeChain: s.causeChain,
    lessons: s.lessons,
    scenes: s.scenes.map((sc) => ({
      id: sc.id,
      ...(sc.causeTags ? { causeTags: sc.causeTags } : {}),
      choices: sc.choices.map(() => 0),
    })),
  };
}

export interface PlanInput {
  scenarios: PlanScenario[];
  notes: NoteRef[];
  date: string;
  seed: string | null;
  reviews: Record<string, ReviewState>;
  /** 학습자 노형·발전소 선택 (T3.18). 없거나 null이면 기존 순서 그대로 */
  plantFocus?: PlantFocus;
  /** 사건 id → 호기 이름 (장면 카드 재정렬용) */
  eventUnits?: Readonly<Record<string, string>>;
}

/**
 * 오늘의 카드 id 목록 (최대 DAILY_SIZE).
 * 순서: 복습할 때가 된 기억 카드 1 → 장면 카드 1(이번 주 테마 장면 먼저) → 원인 사슬·교훈 카드 1 → 남은 재료로 채움.
 * 같은 장면을 두 번 묻지 않는다.
 * 노형·발전소를 골랐으면 장면 카드만 재정렬한다 (docs/13 5.3절, Q4): 내 발전소·테마 → 내 발전소 → 내 노형·테마 →
 * 내 노형 → 다른 노형·테마 → 나머지. 걸러내지 않고, 카드 구성(기억 → 장면 → 구조)은 그대로.
 */
export function planDailyCards(input: PlanInput): string[] {
  const { date, scenarios, notes, reviews } = input;
  const seed = `${date}${SEP}${input.seed ?? "guest"}`;
  const theme = weeklyTheme(date).tag;
  // 카드로 풀 수 있는지만 본다 (장면·선택지 내용은 읽지 않으므로 본문 없는 재료도 된다)
  const ctx: DailyContext = { scenarios: scenarios as Scenario[], notes };
  const valid = (id: string) => resolveDailyCard(id, ctx) !== null;

  const memory = seededShuffle(
    notes.filter((n) => n.kind === "mistake" && reviewDue(n, reviews) <= date),
    `${seed}${SEP}memory`,
  )
    .sort((x, y) => reviewDue(x, reviews).localeCompare(reviewDue(y, reviews)))
    .map((n) => ({ id: ["memory", n.scenarioId, n.sceneId].join(SEP), key: `${n.scenarioId}:${n.sceneId}` }))
    .filter((c) => valid(c.id));

  const tierOf = focusMatcher(input.plantFocus ?? null);
  const tierOfEvent = (eventId: string) => {
    const unit = input.eventUnits?.[eventId];
    return tierOf && unit ? tierOf(unit) : 2;
  };
  const shuffledScenes = seededShuffle(
    scenarios.flatMap((s) =>
      s.scenes.map((sc) => ({
        id: ["scene", s.id, sc.id].join(SEP),
        key: `${s.id}:${sc.id}`,
        themed: (sc.causeTags ?? []).includes(theme),
        tier: tierOfEvent(s.eventId),
      })),
    ),
    `${seed}${SEP}scene`,
  ).filter((c) => valid(c.id));
  // 안정 정렬: 같은 단계 안에서는 섞인 순서 그대로 (선택 안 함이면 모두 같은 단계 → 기존 결과와 같다)
  const scenes = [...shuffledScenes].sort((x, y) => x.tier - y.tier || Number(y.themed) - Number(x.themed));

  const structure = seededShuffle(
    scenarios.flatMap((s) => {
      const out: string[] = [];
      const n = s.causeChain.length;
      if (n >= CHAIN_MIN) {
        const len = Math.min(CHAIN_MAX, n);
        const start = Math.floor(rng(`${seed}${SEP}chain${SEP}${s.id}`)() * (n - len + 1));
        out.push(["chain", s.id, start, len].join(SEP));
      }
      if (s.lessons.length > 0) {
        const r = rng(`${seed}${SEP}lesson${SEP}${s.id}`);
        const pick = Math.floor(r() * s.lessons.length);
        const own = new Set(s.lessons);
        const others = seededShuffle(
          scenarios.flatMap((o) =>
            o.eventId === s.eventId ? [] : o.lessons.map((l, i) => ({ ref: `${o.id}:${i}`, text: l })),
          ),
          `${seed}${SEP}lesson-others${SEP}${s.id}`,
        );
        const seen = new Set<string>();
        const refs: string[] = [];
        for (const o of others) {
          if (refs.length >= LESSON_OPTIONS - 1) break;
          if (own.has(o.text) || seen.has(o.text)) continue;
          seen.add(o.text);
          refs.push(o.ref);
        }
        if (refs.length > 0) out.push(["lesson", s.id, pick, refs.join(",")].join(SEP));
      }
      return out;
    }),
    `${seed}${SEP}structure`,
  ).filter(valid);

  const picked: string[] = [];
  const usedScenes = new Set<string>();
  const take = (c: { id: string; key: string } | undefined) => {
    if (!c || picked.length >= DAILY_SIZE || usedScenes.has(c.key)) return false;
    picked.push(c.id);
    usedScenes.add(c.key);
    return true;
  };
  const nextOf = <T extends { id: string; key: string }>(pool: T[]) => pool.find((c) => !usedScenes.has(c.key));
  const structurePool = structure.map((id) => ({ id, key: id }));

  take(memory[0]);
  take(nextOf(scenes));
  take(nextOf(structurePool));
  // 채우기: 남은 기억 카드 → 장면·구조 카드를 번갈아
  for (const c of memory) take(c);
  let progressed = true;
  while (picked.length < DAILY_SIZE && progressed) {
    progressed = take(nextOf(scenes));
    progressed = take(nextOf(structurePool)) || progressed;
  }
  return picked;
}

// ── 상태 전이 ────────────────────────────────────────────────────────

export function nextReview(prev: ReviewState | undefined, correct: boolean, date: string): ReviewState {
  // 처음 복습에서 맞히면 바로 2단계(3일), 놓치면 언제든 1일 뒤부터
  const stage = correct ? Math.min(prev ? prev.stage + 1 : 1, REVIEW_INTERVALS.length - 1) : 0;
  return { stage, due: addDays(date, REVIEW_INTERVALS[stage]) };
}

export interface DailyAnswer {
  date: string;
  /** 오늘 계획 (그날 처음 응답이면 이 목록을 고정한다) */
  planIds: string[];
  cardId: string;
  correct: boolean;
  causeTags: CauseTag[];
  /** 기억 카드면 복습 상태를 고칠 노트 id */
  reviewNoteId?: string;
  /** 씨앗이 아직 없으면 저장할 값 (화면이 무작위로 만든다) */
  newSeed?: string;
}

export interface DailyTransition {
  challenge: ChallengeState;
  /** 새로 센 응답인지 (이미 푼 카드·계획에 없는 카드는 false) */
  counted: boolean;
  /** 이번 응답으로 오늘 카드를 모두 마쳤는지 */
  completedNow: boolean;
}

export function answerDaily(c: ChallengeState, a: DailyAnswer): DailyTransition {
  const day: DailyDay =
    c.day && c.day.date === a.date ? c.day : { date: a.date, cardIds: [...a.planIds], answers: {} };
  if (!day.cardIds.includes(a.cardId) || a.cardId in day.answers) {
    return { challenge: c, counted: false, completedNow: false };
  }
  const answers = { ...day.answers, [a.cardId]: a.correct };
  const completedNow = day.cardIds.every((id) => id in answers);
  const theme = weeklyTheme(a.date);
  const themed = a.causeTags.includes(theme.tag);
  const prevWeek = c.week && c.week.start === theme.start ? c.week.answered : 0;
  const week = themed ? { start: theme.start, answered: prevWeek + 1 } : c.week;
  const reviews = a.reviewNoteId
    ? { ...c.reviews, [a.reviewNoteId]: nextReview(c.reviews[a.reviewNoteId], a.correct, a.date) }
    : c.reviews;
  return {
    challenge: { seed: c.seed ?? a.newSeed ?? null, day: { ...day, answers }, week, reviews },
    counted: true,
    completedNow,
  };
}

export interface DailyStatus {
  cardIds: string[];
  done: number;
  total: number;
  finished: boolean;
}

/** 오늘 상태: 이미 시작했으면 저장된 목록, 아니면 계획 */
export function dailyStatus(c: ChallengeState, date: string, planIds: string[]): DailyStatus {
  if (c.day && c.day.date === date) {
    const done = c.day.cardIds.filter((id) => id in c.day!.answers).length;
    const total = c.day.cardIds.length;
    return { cardIds: c.day.cardIds, done, total, finished: total > 0 && done === total };
  }
  return { cardIds: planIds, done: 0, total: planIds.length, finished: false };
}

/** 이번 주 테마와 그 유형 카드를 푼 수 */
export function weeklyProgress(c: ChallengeState, date: string): WeeklyTheme & { answered: number } {
  const theme = weeklyTheme(date);
  return { ...theme, answered: c.week && c.week.start === theme.start ? c.week.answered : 0 };
}
