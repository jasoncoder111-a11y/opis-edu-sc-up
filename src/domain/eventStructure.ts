/**
 * 사건 구조화 내용 (03_PRD F-LIB-03: 타임라인·원인 사슬·조치·교훈, 04_TRD 4절).
 * 파이프라인이 만들고 사람이 게시한 DB 행을 화면용 값으로 바꾼다. 모양이 다른 행은 버린다.
 */
export type CauseLevel = "direct" | "contributing" | "root";
export type CauseAnalyst = "operator" | "kins";
export type ActionTerm = "short" | "long";

export interface TimelineEntry {
  seq: number;
  /** 'YYYY-MM-DD' (서울 기준). 시각을 모르면 null */
  date: string | null;
  /** 'HH:MM', 원문이 초까지 적었으면 'HH:MM:SS' (서울 기준) */
  time: string | null;
  actor: string | null;
  description: string;
  isDecisionPoint: boolean;
  page: number | null;
}
export interface CauseEntry {
  level: CauseLevel;
  analyst: CauseAnalyst;
  description: string;
  tags: string[];
  page: number | null;
}
export interface ActionEntry {
  term: ActionTerm;
  description: string;
  dueText: string | null;
}
export interface LessonEntry {
  text: string;
  tags: string[];
}
export interface EventStructure {
  timeline: TimelineEntry[];
  causes: CauseEntry[];
  actions: ActionEntry[];
  lessons: LessonEntry[];
}

export const CAUSE_LEVEL_LABEL: Record<CauseLevel, string> = { direct: "직접 원인", contributing: "기여 원인", root: "근본 원인" };
export const CAUSE_ANALYST_LABEL: Record<CauseAnalyst, string> = { operator: "원전운영자 분석", kins: "KINS 판단" };
export const ACTION_TERM_LABEL: Record<ActionTerm, string> = { short: "단기 조치", long: "중장기 조치" };

const LEVEL_ORDER: CauseLevel[] = ["direct", "contributing", "root"];
const TERM_ORDER: ActionTerm[] = ["short", "long"];

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const page = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : []);

/** 'HH:MM:SS' → 초가 00이면 'HH:MM', 아니면 그대로 (원문이 초까지 적은 시각만 초를 보인다) */
export function clockText(hms: string): string {
  return hms.endsWith(":00") ? hms.slice(0, 5) : hms;
}

/** timestamptz → 서울 날짜·시각('HH:MM' 또는 'HH:MM:SS'). 읽을 수 없으면 둘 다 null */
export function seoulDateTime(iso: unknown): { date: string | null; time: string | null } {
  if (typeof iso !== "string") return { date: null, time: null };
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return { date: null, time: null };
  const kst = new Date(ms + 9 * 60 * 60 * 1000).toISOString();
  return { date: kst.slice(0, 10), time: clockText(kst.slice(11, 19)) };
}

/** DB 행 묶음 → 화면용 구조. 타임라인은 순번, 원인은 직접→기여→근본, 조치는 단기→중장기 순 */
export function toEventStructure(rows: { timeline?: unknown; causes?: unknown; actions?: unknown; lessons?: unknown }): EventStructure {
  const list = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(isRow) : []);

  const timeline: TimelineEntry[] = [];
  for (const r of list(rows.timeline)) {
    const description = text(r.description);
    if (description === null || typeof r.seq !== "number") continue;
    timeline.push({
      seq: r.seq,
      ...seoulDateTime(r.occurred_at),
      actor: text(r.actor),
      description,
      isDecisionPoint: r.is_decision_point === true,
      page: page(r.source_page),
    });
  }
  timeline.sort((a, b) => a.seq - b.seq);

  const causes: CauseEntry[] = [];
  for (const r of list(rows.causes)) {
    const description = text(r.description);
    const level = LEVEL_ORDER.find((l) => l === r.level);
    const analyst = r.analyst === "operator" || r.analyst === "kins" ? r.analyst : null;
    if (description === null || !level || !analyst) continue;
    causes.push({ level, analyst, description, tags: strings(r.cause_tags), page: page(r.source_page) });
  }
  causes.sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)); // 안정 정렬: 같은 단계는 받은 순서

  const actions: ActionEntry[] = [];
  for (const r of list(rows.actions)) {
    const description = text(r.description);
    const term = TERM_ORDER.find((t) => t === r.term);
    if (description === null || !term) continue;
    actions.push({ term, description, dueText: text(r.due_text) });
  }
  actions.sort((a, b) => TERM_ORDER.indexOf(a.term) - TERM_ORDER.indexOf(b.term));

  const lessons: LessonEntry[] = [];
  for (const r of list(rows.lessons)) {
    const t = text(r.text);
    if (t !== null) lessons.push({ text: t, tags: strings(r.cause_tags) });
  }
  return { timeline, causes, actions, lessons };
}

export function isEmptyStructure(s: EventStructure): boolean {
  return s.timeline.length + s.causes.length + s.actions.length + s.lessons.length === 0;
}

/** 타임라인을 날짜별로 묶는다 (날짜 없는 항목은 앞 항목의 날짜에 붙고, 맨 앞이면 null 묶음) */
export function timelineByDate(timeline: TimelineEntry[]): { date: string | null; items: TimelineEntry[] }[] {
  const groups: { date: string | null; items: TimelineEntry[] }[] = [];
  for (const t of timeline) {
    const last = groups[groups.length - 1];
    if (last && (t.date === null || t.date === last.date)) last.items.push(t);
    else groups.push({ date: t.date, items: [t] });
  }
  return groups;
}

export interface StructureSummary {
  /** 단계마다 첫 원인 하나씩 (직접 → 기여 → 근본) */
  causeChain: CauseEntry[];
  /** 앞에서부터 최대 3개 */
  keyLessons: LessonEntry[];
  decisionPoints: number;
}

/** 사건 상세 "3분 요약" (F-LIB-03): 사람이 게시한 구조화 내용에서 뽑기만 하고 새 문장을 만들지 않는다 */
export function structureSummary(s: EventStructure): StructureSummary {
  const causeChain = LEVEL_ORDER.flatMap((l) => s.causes.find((c) => c.level === l) ?? []);
  return {
    causeChain,
    keyLessons: s.lessons.slice(0, 3),
    decisionPoints: s.timeline.filter((t) => t.isDecisionPoint).length,
  };
}
