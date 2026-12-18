/** 학습자 진행 상태와 완료 처리 규칙 (순수 함수). 저장 방식은 ports/progressRepo가 맡는다. */
import { cardRarity, type CardRarity, type OpisEvent } from "./event";
import type { JobMode } from "./scenario";
import { normalizePlantFocus, type PlantFocus } from "./plantFocus";
import { emptyGuide, normalizeGuide, type GuideState } from "./guide";
import { xpForCompletion, xpForDailyCard } from "./gamification/xp";
import {
  answerDaily,
  emptyChallenge,
  normalizeChallenge,
  type ChallengeState,
  type DailyAnswer,
} from "./gamification/daily";
import { emptyStreak, recordActivity, type Streak } from "./gamification/streak";

export interface Note {
  id: string;
  eventId: string;
  scenarioId: string;
  sceneId: string;
  kind: "mistake" | "memo";
  body: string;
  createdAt: string;
}

export interface Progress {
  jobMode: JobMode | null;
  /** 내 노형 또는 내 발전소 (F-USR-06). null = 선택 안 함 (기본) */
  plantFocus: PlantFocus;
  xp: number;
  streak: Streak;
  completedScenarios: string[];
  /**
   * `${scenarioId}:${sceneId}` — 완료한 시나리오에서 아직 한 번도 최선 선택을 못 한 장면.
   * 오답 노트와 따로 둔다 (노트는 지울 수 있음). 원인유형 배지 진척의 근거 (gamification/badges).
   */
  missedScenes: string[];
  collection: Record<string, { rarity: CardRarity; acquiredAt: string }>;
  notes: Note[];
  /** 하루 3분 도전·주간 테마·기억 카드 복습 상태 (gamification/daily) */
  challenge: ChallengeState;
  /** 첫 사용 가이드 진행 (09 6절): 첫 실행·본 안내·해 본 동작 */
  guide: GuideState;
}

const JOB_MODES: readonly unknown[] = ["operator", "maintenance", "other"] satisfies JobMode[];

export const emptyProgress: Progress = {
  jobMode: null,
  plantFocus: null,
  xp: 0,
  streak: emptyStreak,
  completedScenarios: [],
  missedScenes: [],
  collection: {},
  notes: [],
  challenge: emptyChallenge,
  guide: emptyGuide,
};

export interface CompletionEvent {
  scenarioId: string;
  event: Pick<OpisEvent, "id" | "inesGrade" | "safetyCultureUpgrade">;
  bestChoices: number;
  mistakes: Omit<Note, "id" | "createdAt" | "kind">[];
  today: string; // YYYY-MM-DD (사용자 시간대 기준)
  now: string; // ISO
}

export interface CompletionOutcome {
  progress: Progress;
  xpGained: number;
  newCard: boolean;
  usedRestToken: boolean;
}

export function applyCompletion(p: Progress, c: CompletionEvent): CompletionOutcome {
  const firstTime = !p.completedScenarios.includes(c.scenarioId);
  const xpGained = xpForCompletion({ bestChoices: c.bestChoices, firstTime });
  const { streak, usedRestToken } = recordActivity(p.streak, c.today);
  const newCard = !p.collection[c.event.id];
  const collection = newCard
    ? { ...p.collection, [c.event.id]: { rarity: cardRarity(c.event), acquiredAt: c.now } }
    : p.collection;
  // 놓친 장면: 처음 완료는 이번 오답 그대로, 다시 풀기는 "이전에도 놓쳤고 이번에도 놓친" 장면만 남긴다
  const prefix = `${c.scenarioId}:`;
  const nowMissed = c.mistakes.map((m) => `${c.scenarioId}:${m.sceneId}`);
  const others = p.missedScenes.filter((k) => !k.startsWith(prefix));
  const stillMissed = firstTime
    ? [...new Set(nowMissed)]
    : p.missedScenes.filter((k) => k.startsWith(prefix) && nowMissed.includes(k));
  const existing = new Set(p.notes.map((n) => `${n.scenarioId}:${n.sceneId}`));
  const newNotes: Note[] = c.mistakes
    .filter((m) => !existing.has(`${m.scenarioId}:${m.sceneId}`))
    .map((m) => ({ ...m, id: `${m.scenarioId}:${m.sceneId}`, kind: "mistake", createdAt: c.now }));
  return {
    progress: {
      ...p,
      xp: p.xp + xpGained,
      streak,
      completedScenarios: firstTime ? [...p.completedScenarios, c.scenarioId] : p.completedScenarios,
      missedScenes: [...others, ...stillMissed],
      collection,
      notes: [...newNotes, ...p.notes],
    },
    xpGained,
    newCard,
    usedRestToken,
  };
}

export interface DailyOutcome {
  progress: Progress;
  xpGained: number;
  /** 이번 응답으로 오늘 카드를 모두 마쳤는지 */
  completedNow: boolean;
  usedRestToken: boolean;
}

/**
 * 하루 3분 도전 카드 응답. 카드마다 XP, 그날 카드를 모두 마치면 완주 보너스와 함께
 * 연속일을 시나리오 완료와 같은 규칙(recordActivity)으로 센다. 이미 푼 카드는 바뀌지 않는다.
 */
export function applyDailyAnswer(p: Progress, a: DailyAnswer): DailyOutcome {
  const t = answerDaily(p.challenge, a);
  if (!t.counted) return { progress: p, xpGained: 0, completedNow: false, usedRestToken: false };
  const xpGained = xpForDailyCard({ completesDay: t.completedNow });
  const { streak, usedRestToken } = t.completedNow
    ? recordActivity(p.streak, a.date)
    : { streak: p.streak, usedRestToken: false };
  return {
    progress: { ...p, xp: p.xp + xpGained, streak, challenge: t.challenge },
    xpGained,
    completedNow: t.completedNow,
    usedRestToken,
  };
}

export function removeNote(p: Progress, noteId: string): Progress {
  return { ...p, notes: p.notes.filter((n) => n.id !== noteId) };
}

/** 저장소에서 읽은 값이 일부 깨져 있어도 안전하게 복원 */
export function normalizeProgress(raw: unknown): Progress {
  if (!raw || typeof raw !== "object") return emptyProgress;
  const r = raw as Partial<Progress>;
  const notes = Array.isArray(r.notes) ? r.notes : [];
  const jobMode = JOB_MODES.includes(r.jobMode as JobMode) ? (r.jobMode as JobMode) : null;
  const completedScenarios = Array.isArray(r.completedScenarios) ? r.completedScenarios : [];
  return {
    jobMode,
    plantFocus: normalizePlantFocus(r.plantFocus),
    xp: typeof r.xp === "number" ? r.xp : 0,
    streak: { ...emptyStreak, ...(r.streak ?? {}) },
    completedScenarios,
    // 이 필드가 생기기 전 기록은 오답 노트로 추정한다
    missedScenes: Array.isArray(r.missedScenes)
      ? r.missedScenes.filter((k): k is string => typeof k === "string")
      : notes.filter((n) => n?.kind === "mistake").map((n) => `${n.scenarioId}:${n.sceneId}`),
    collection: r.collection && typeof r.collection === "object" ? r.collection : {},
    notes,
    challenge: normalizeChallenge(r.challenge),
    guide: normalizeGuide(r.guide, { jobMode, completedCount: completedScenarios.length }),
  };
}

/** 아무 기록도 없는 상태인지 (처음 로그인할 때 체험 기록을 옮길지 판단) */
export function isEmptyProgress(p: Progress): boolean {
  return (
    p.jobMode === null &&
    p.plantFocus === null &&
    p.xp === 0 &&
    p.completedScenarios.length === 0 &&
    Object.keys(p.collection).length === 0 &&
    p.notes.length === 0 &&
    !p.guide.firstRunDone &&
    p.guide.seen.length === 0 &&
    p.guide.done.length === 0
  );
}
