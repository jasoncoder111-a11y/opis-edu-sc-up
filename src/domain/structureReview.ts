/** 사건 구조화 내용(타임라인·원인·조치·교훈) 검수·게시 규칙 (T6.3 일부, 순수 함수). */
export const STRUCTURE_TABLES = ["timeline_items", "causes", "actions", "lessons"] as const;
export type StructureTable = (typeof STRUCTURE_TABLES)[number];

export interface StructureCounts {
  /** 게시 전(초안·검수 대기) 행 수 */
  pending: number;
  published: number;
}

/** 표별 (event_id, status) 행 → 사건별 개수 */
export function tallyByEvent(rows: readonly unknown[]): Map<string, StructureCounts> {
  const out = new Map<string, StructureCounts>();
  for (const r of rows) {
    if (typeof r !== "object" || r === null) continue;
    const { event_id: id, status } = r as Record<string, unknown>;
    if (typeof id !== "string") continue;
    const c = out.get(id) ?? { pending: 0, published: 0 };
    if (status === "published") c.published += 1;
    else c.pending += 1;
    out.set(id, c);
  }
  return out;
}

export type StructureAction = "publish" | "unpublish";

export function parseStructureAction(raw: unknown): StructureAction | null {
  return raw === "publish" || raw === "unpublish" ? raw : null;
}

export function structureReviewHref(eventId?: string): string {
  return eventId ? `/admin/structure?event=${encodeURIComponent(eventId)}` : "/admin/structure";
}

/** 검수 화면에서 고칠 구조화 한 줄 (T6.3). 글 열·쪽 열 이름은 표마다 다르다 (contentEdit EDIT_FIELDS) */
export interface StructureEditRow {
  table: StructureTable;
  id: string;
  published: boolean;
  /** 예: "타임라인 3 · 14:05", "직접 원인 · KINS 판단", "단기 조치", "교훈" */
  heading: string;
  text: string;
  /** 근거 쪽 (타임라인·원인만 열이 있다) */
  page: number | null;
  /** 조치 기한 */
  dueText: string | null;
}

const LEVEL_LABEL: Record<string, string> = { direct: "직접 원인", contributing: "기여 원인", root: "근본 원인" };
const ANALYST_LABEL: Record<string, string> = { operator: "원전운영자 분석", kins: "KINS 판단" };
const TERM_LABEL: Record<string, string> = { short: "단기 조치", long: "중장기 조치" };
const LEVELS = ["direct", "contributing", "root"];
const TERMS = ["short", "long"];

type RawRow = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const pageOf = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);

function kstTime(iso: unknown): string | null {
  if (typeof iso !== "string" || Number.isNaN(Date.parse(iso))) return null;
  return new Date(Date.parse(iso) + 9 * 60 * 60 * 1000).toISOString().slice(0, 16).replace("T", " ");
}

/** 표별 DB 행 → 고칠 줄 목록 (타임라인 순번 → 원인 직접·기여·근본 → 조치 단기·중장기 → 교훈). id 없는 행은 뺀다 */
export function structureEditRows(rows: Partial<Record<StructureTable, readonly RawRow[]>>): StructureEditRow[] {
  const base = (table: StructureTable, r: RawRow) => ({ table, id: str(r.id), published: r.status === "published" });
  const timeline = [...(rows.timeline_items ?? [])]
    .sort((a, b) => Number(a.seq) - Number(b.seq))
    .map((r) => ({
      ...base("timeline_items", r),
      heading: [`타임라인 ${typeof r.seq === "number" ? r.seq : ""}`.trim(), kstTime(r.occurred_at)].filter(Boolean).join(" · "),
      text: str(r.description),
      page: pageOf(r.source_page),
      dueText: null,
    }));
  const causes = [...(rows.causes ?? [])]
    .sort((a, b) => LEVELS.indexOf(str(a.level)) - LEVELS.indexOf(str(b.level)))
    .map((r) => ({
      ...base("causes", r),
      heading: [LEVEL_LABEL[str(r.level)] ?? "원인", ANALYST_LABEL[str(r.analyst)]].filter(Boolean).join(" · "),
      text: str(r.description),
      page: pageOf(r.source_page),
      dueText: null,
    }));
  const actions = [...(rows.actions ?? [])]
    .sort((a, b) => TERMS.indexOf(str(a.term)) - TERMS.indexOf(str(b.term)))
    .map((r) => ({
      ...base("actions", r),
      heading: TERM_LABEL[str(r.term)] ?? "조치",
      text: str(r.description),
      page: null,
      dueText: str(r.due_text) || null,
    }));
  const lessons = (rows.lessons ?? []).map((r) => ({ ...base("lessons", r), heading: "교훈", text: str(r.text), page: null, dueText: null }));
  return [...timeline, ...causes, ...actions, ...lessons].filter((r) => r.id !== "");
}
