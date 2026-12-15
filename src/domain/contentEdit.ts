/**
 * 검수 화면 내용 고치기 (T6.3, 05_UXUI 5.9 "우측 생성 콘텐츠 편집"). 순수 함수만.
 * 고칠 수 있는 표·열은 DB 함수 edit_content(마이그레이션 023)의 목록과 같다. 게시 상태(status·reviewed_at)는 여기 없다.
 */
import { parseUuid } from "./figureReview";
import type { Citation } from "./scenario";

/** 입력 형식. text: 꼭 채움, optionalText: 비우면 null, lines: 한 줄에 하나, page: 쪽 번호(비우면 null), citations: 근거 쪽 목록 */
export type EditKind = "text" | "optionalText" | "lines" | "page" | "citations";

export interface EditField {
  label: string;
  kind: EditKind;
}

export const EDIT_FIELDS = {
  scenes: {
    narrative: { label: "장면 서술", kind: "text" },
    question: { label: "질문", kind: "text" },
    visible_info: { label: "보이는 정보", kind: "lines" },
  },
  choices: {
    label: { label: "선택지", kind: "text" },
    outcome_text: { label: "실제로는", kind: "optionalText" },
    why_plausible: { label: "왜 그럴듯했나", kind: "optionalText" },
    missed_cues: { label: "놓친 단서", kind: "optionalText" },
    correct_action: { label: "이렇게 하면", kind: "optionalText" },
    evidence: { label: "원문 발췌", kind: "lines" },
    citations: { label: "근거 쪽", kind: "citations" },
  },
  timeline_items: {
    description: { label: "타임라인 내용", kind: "text" },
    source_page: { label: "근거 쪽", kind: "page" },
  },
  causes: {
    description: { label: "원인 내용", kind: "text" },
    source_page: { label: "근거 쪽", kind: "page" },
  },
  actions: {
    description: { label: "조치 내용", kind: "text" },
    due_text: { label: "기한", kind: "optionalText" },
  },
  lessons: {
    text: { label: "교훈", kind: "text" },
  },
} as const satisfies Record<string, Record<string, EditField>>;

export type EditTable = keyof typeof EDIT_FIELDS;
export type EditValue = string | number | null | string[] | Citation[];

export interface EditTarget {
  table: EditTable;
  id: string;
  column: string;
  field: EditField;
}

export const EDIT_TEXT_MAX = 2000;
export const EDIT_LINE_MAX = 500;
export const EDIT_LINES_MAX = 20;
export const EDIT_PAGE_MAX = 999;

function fieldOf(table: unknown, column: unknown): EditField | null {
  if (typeof table !== "string" || typeof column !== "string" || !Object.hasOwn(EDIT_FIELDS, table)) return null;
  const cols = EDIT_FIELDS[table as EditTable] as Record<string, EditField>;
  return Object.hasOwn(cols, column) ? cols[column] : null;
}

/** 폼의 표·행 id·열 → 고칠 대상. 목록 밖이면 null */
export function parseEditTarget(table: unknown, id: unknown, column: unknown): EditTarget | null {
  const field = fieldOf(table, column);
  const uuid = parseUuid(id);
  if (!field || !uuid) return null;
  return { table: table as EditTable, id: uuid, column: column as string, field };
}

/** 기록의 reason_code('표.열') → 화면 이름 */
export function editFieldLabel(reasonCode: string | null): string {
  const [table, column] = (reasonCode ?? "").split(".");
  return fieldOf(table, column)?.label ?? "내용";
}

const DOC_LABEL: Record<Citation["document"], string> = { investigation: "조사보고서", grade: "등급평가" };
const DOC_BY_LABEL: Record<string, Citation["document"]> = { 조사보고서: "investigation", 조사: "investigation", 등급평가: "grade", 등급: "grade" };

/** 근거 쪽 한 줄: "조사보고서 12쪽" 또는 "조사보고서 12쪽 · 2. 사건경위" */
export function citationLine(c: Citation): string {
  return [`${DOC_LABEL[c.document]}${c.page ? ` ${c.page}쪽` : ""}`, c.section].filter(Boolean).join(" · ");
}

const CITATION_LINE = /^(조사보고서|조사|등급평가|등급)\s*(\d+)?\s*쪽?\s*(?:·\s*(.*))?$/;

function lines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "");
}

export type ParsedEdit = { ok: true; value: EditValue } | { ok: false; message: string };

/** 입력 글 → 저장할 값. 형식이 틀리면 고칠 점 문구 */
export function parseEditValue(kind: EditKind, raw: unknown): ParsedEdit {
  const s = typeof raw === "string" ? raw : "";
  switch (kind) {
    case "text":
    case "optionalText": {
      const t = s.trim();
      if (!t) return kind === "text" ? { ok: false, message: "비워 둘 수 없어요." } : { ok: true, value: null };
      if (t.length > EDIT_TEXT_MAX) return { ok: false, message: `${EDIT_TEXT_MAX}자 이하로 적어 주세요.` };
      return { ok: true, value: t };
    }
    case "lines": {
      const ls = lines(s);
      if (ls.length > EDIT_LINES_MAX) return { ok: false, message: `${EDIT_LINES_MAX}줄 이하로 적어 주세요.` };
      if (ls.some((l) => l.length > EDIT_LINE_MAX)) return { ok: false, message: `한 줄은 ${EDIT_LINE_MAX}자 이하로 적어 주세요.` };
      return { ok: true, value: ls };
    }
    case "page": {
      const t = s.trim();
      if (!t) return { ok: true, value: null };
      const n = Number(t);
      if (!/^\d+$/.test(t) || n < 1 || n > EDIT_PAGE_MAX) return { ok: false, message: `쪽 번호는 1~${EDIT_PAGE_MAX} 사이 숫자로 적어 주세요.` };
      return { ok: true, value: n };
    }
    case "citations": {
      const ls = lines(s);
      if (ls.length > EDIT_LINES_MAX) return { ok: false, message: `${EDIT_LINES_MAX}줄 이하로 적어 주세요.` };
      const out: Citation[] = [];
      for (const [i, l] of ls.entries()) {
        const m = CITATION_LINE.exec(l);
        const page = m?.[2] ? Number(m[2]) : undefined;
        if (!m || (page !== undefined && (page < 1 || page > EDIT_PAGE_MAX))) {
          return { ok: false, message: `${i + 1}번째 줄을 "조사보고서 12쪽" 또는 "등급평가 3쪽 · 절 이름"처럼 적어 주세요.` };
        }
        const section = m[3]?.trim();
        out.push({ document: DOC_BY_LABEL[m[1]], ...(page ? { page } : {}), ...(section ? { section: section.slice(0, EDIT_LINE_MAX) } : {}) });
      }
      return { ok: true, value: out };
    }
  }
}

/** 지금 값 → 입력란 처음 글 */
export function editInitialText(kind: EditKind, value: EditValue | undefined): string {
  if (value === null || value === undefined) return "";
  if (kind === "citations") return (value as Citation[]).map(citationLine).join("\n");
  if (Array.isArray(value)) return (value as string[]).join("\n");
  return String(value);
}

// ---------- 고친 기록 (reviews decision='edit') ----------

function showValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "(비움)";
  if (Array.isArray(v)) {
    if (v.length === 0) return "(비움)";
    return v
      .map((x) =>
        x && typeof x === "object" && "document" in x && (x.document === "investigation" || x.document === "grade")
          ? citationLine(x as Citation)
          : String(x),
      )
      .join(" / ");
  }
  return String(v);
}

export interface EditRecord {
  label: string;
  before: string;
  after: string;
}

/** 고친 기록 1행 → 화면 문구. comment는 DB 함수가 남긴 {"id","before","after"} JSON 글자 */
export function describeEdit(reasonCode: string | null, comment: string | null): EditRecord {
  let parsed: { before?: unknown; after?: unknown } = {};
  try {
    const v: unknown = JSON.parse(comment ?? "");
    if (v && typeof v === "object") parsed = v as typeof parsed;
  } catch {
    // 모양이 다르면 이전·이후 없이 이름만
  }
  return { label: editFieldLabel(reasonCode), before: showValue(parsed.before), after: showValue(parsed.after) };
}

// ---------- 규칙 경고 (pipeline/qa/rules.py 중 원문 없이 바로 되는 것만, AI 호출 없음) ----------

/** pipeline/qa/rules.py BLAME_WORDS와 같게 유지 */
export const REVIEW_BLAME_WORDS = ["틀렸습니다", "실수했", "잘못했", "부주의", "한심", "작업자 실수", "안일"];
/** 가정·예상 결과 표현 (pipeline/qa/rules.py _HYPOTHETICAL과 같은 규칙) */
const HYPOTHETICAL = /(았|었|였|했)다면|더라면|수 있(습니다|어요|다|음|었)/;

function blame(texts: (string | null | undefined)[]): string[] {
  const all = texts.filter(Boolean).join("\n");
  return REVIEW_BLAME_WORDS.filter((w) => all.includes(w)).map((w) => `비난 표현 '${w}'이(가) 있어요`);
}

export interface ChoiceDraft {
  label: string;
  outcomeText: string | null;
  whyPlausible: string | null;
  missedCues: string | null;
  correctAction: string | null;
  citations: Citation[];
}

/** 선택지 경고. 인용 없음이 맨 앞 (UX 5.9 "인용 없는 항목은 노란 경고") */
export function choiceWarnings(c: ChoiceDraft): string[] {
  const out: string[] = [];
  if (c.citations.length === 0) out.push("근거 인용이 없어요");
  else if (c.citations.some((x) => !x.page)) out.push("쪽 번호 없는 인용이 있어요");
  if (!(c.outcomeText && c.whyPlausible && c.missedCues && c.correctAction)) out.push("결과·해설 칸 중 빈 칸이 있어요");
  if (c.outcomeText && HYPOTHETICAL.test(c.outcomeText)) out.push("'실제로는'이 가정·예상 결과로 보여요. 보고서에 적힌 실제 경과로 적어 주세요");
  return [...out, ...blame([c.label, c.outcomeText, c.whyPlausible, c.missedCues, c.correctAction])];
}

export function sceneWarnings(s: { narrative: string; question: string; visibleInfo: string[] }): string[] {
  return [...(s.visibleInfo.length === 0 ? ["보이는 정보가 없어요"] : []), ...blame([s.narrative, s.question, ...s.visibleInfo])];
}

/** 구조화 항목 경고: 근거 쪽 열이 있는 표(타임라인·원인)는 쪽이 없으면 경고 */
export function structureItemWarnings(table: "timeline_items" | "causes" | "actions" | "lessons", text: string, page: number | null): string[] {
  const out: string[] = [];
  if ((table === "timeline_items" || table === "causes") && page === null) out.push("근거 쪽이 없어요");
  return [...out, ...blame([text])];
}

/**
 * 고치는 중인 한 칸의 경고 (입력할 때마다 화면에서 다시 계산). 형식이 틀리면 빈 목록(저장 때 형식 문구가 따로 나온다).
 * 여러 칸을 함께 봐야 하는 경고(해설 빈 칸 등)는 저장 뒤 항목 경고로 보인다.
 */
export function draftWarnings(table: EditTable, column: string, raw: string): string[] {
  const field = fieldOf(table, column);
  if (!field) return [];
  const parsed = parseEditValue(field.kind, raw);
  if (!parsed.ok) return [];
  const v = parsed.value;
  if (field.kind === "citations") {
    const cs = v as Citation[];
    return cs.length === 0 ? ["근거 인용이 없어요"] : cs.some((c) => !c.page) ? ["쪽 번호 없는 인용이 있어요"] : [];
  }
  if (field.kind === "page") return v === null && (table === "timeline_items" || table === "causes") ? ["근거 쪽이 없어요"] : [];
  const texts = Array.isArray(v) ? (v as string[]) : [v as string | null];
  const out: string[] = [];
  if (table === "scenes" && column === "visible_info" && texts.length === 0) out.push("보이는 정보가 없어요");
  if (table === "choices" && column === "outcome_text" && typeof v === "string" && HYPOTHETICAL.test(v)) {
    out.push("'실제로는'이 가정·예상 결과로 보여요. 보고서에 적힌 실제 경과로 적어 주세요");
  }
  return [...out, ...blame(texts)];
}
