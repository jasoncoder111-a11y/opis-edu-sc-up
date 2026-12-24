/** DB 시나리오 행(scenarios + scenes + choices) → 앱 Scenario. 순수 함수만 (어댑터가 RLS로 읽은 게시 행을 넘긴다). */
import type { ContentStatus } from "./event";
import type { Choice, Citation, JobMode, QaStatus, Scenario, Scene } from "./scenario";

export interface ChoiceRow {
  id: string;
  seq: number;
  label: string;
  is_best: boolean;
  outcome_text: string | null;
  why_plausible: string | null;
  missed_cues: string | null;
  correct_action: string | null;
  citations: unknown;
}

export interface SceneRow {
  id: string;
  seq: number;
  clock_label: string | null;
  narrative: string;
  question: string;
  visible_info: unknown;
  choices: ChoiceRow[] | null;
}

export interface ScenarioRow {
  id: string;
  job_mode: JobMode;
  title: string;
  summary: string | null;
  difficulty: number;
  status: ContentStatus;
  qa_status: QaStatus;
  reviewed_at: string | null;
  cause_chain: string[] | null;
  lessons: string[] | null;
  /** 앱 사건 id = events.source_folder. id(DB uuid)는 원인 행을 찾을 때만 쓴다 (장면 원인유형 태그) */
  events: { id?: string; source_folder: string | null } | null;
  scenes: SceneRow[] | null;
}

/** jsonb 인용 [{document, page?, section?, document_id?}] → 앱 Citation (모르는 문서 종류는 버린다) */
export function toCitations(v: unknown): Citation[] {
  if (!Array.isArray(v)) return [];
  const out: Citation[] = [];
  for (const c of v) {
    if (!c || typeof c !== "object") continue;
    const { document, page, section } = c as Record<string, unknown>;
    if (document !== "investigation" && document !== "grade") continue;
    out.push({
      document,
      ...(typeof page === "number" ? { page } : {}),
      ...(typeof section === "string" && section ? { section } : {}),
    });
  }
  return out;
}

function toChoice(c: ChoiceRow): Choice {
  return {
    id: c.id,
    label: c.label,
    isBest: c.is_best,
    outcomeText: c.outcome_text ?? "",
    whyPlausible: c.why_plausible ?? "",
    missedCues: c.missed_cues ?? "",
    correctAction: c.correct_action ?? "",
    citations: toCitations(c.citations),
  };
}

function toScene(s: SceneRow): Scene {
  return {
    id: s.id,
    seq: s.seq,
    clockLabel: s.clock_label ?? "",
    narrative: s.narrative,
    visibleInfo: Array.isArray(s.visible_info) ? s.visible_info.filter((x): x is string => typeof x === "string") : [],
    question: s.question,
    choices: [...(s.choices ?? [])].sort((a, b) => a.seq - b.seq).map(toChoice),
  };
}

/** 사건 연결(source_folder)이나 장면이 없으면 학습에 쓸 수 없어 null */
export function toScenario(r: ScenarioRow): Scenario | null {
  const eventId = r.events?.source_folder;
  const scenes = [...(r.scenes ?? [])].sort((a, b) => a.seq - b.seq).map(toScene);
  if (!eventId || scenes.length === 0) return null;
  return {
    id: r.id,
    eventId,
    jobMode: r.job_mode,
    title: r.title,
    summary: r.summary ?? "",
    difficulty: r.difficulty,
    status: r.status,
    qaStatus: r.qa_status,
    isSample: false,
    reviewedAt: r.reviewed_at,
    causeChain: r.cause_chain ?? [],
    lessons: r.lessons ?? [],
    scenes,
  };
}
