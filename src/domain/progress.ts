/** 학습자 진행 상태와 완료 처리 규칙 (순수 함수). 저장 방식은 ports/progressRepo가 맡는다. */
import { cardRarity, type CardRarity, type OpisEvent } from "./event";
import type { JobMode } from "./scenario";
import { xpForCompletion } from "./gamification/xp";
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
  xp: number;
  streak: Streak;
  completedScenarios: string[];
  collection: Record<string, { rarity: CardRarity; acquiredAt: string }>;
  notes: Note[];
}

export const emptyProgress: Progress = {
  jobMode: null,
  xp: 0,
  streak: emptyStreak,
  completedScenarios: [],
  collection: {},
  notes: [],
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
      collection,
      notes: [...newNotes, ...p.notes],
    },
    xpGained,
    newCard,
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
  return {
    jobMode: r.jobMode ?? null,
    xp: typeof r.xp === "number" ? r.xp : 0,
    streak: { ...emptyStreak, ...(r.streak ?? {}) },
    completedScenarios: Array.isArray(r.completedScenarios) ? r.completedScenarios : [],
    collection: r.collection && typeof r.collection === "object" ? r.collection : {},
    notes: Array.isArray(r.notes) ? r.notes : [],
  };
}

/** 아무 기록도 없는 상태인지 (처음 로그인할 때 체험 기록을 옮길지 판단) */
export function isEmptyProgress(p: Progress): boolean {
  return (
    p.jobMode === null &&
    p.xp === 0 &&
    p.completedScenarios.length === 0 &&
    Object.keys(p.collection).length === 0 &&
    p.notes.length === 0
  );
}
