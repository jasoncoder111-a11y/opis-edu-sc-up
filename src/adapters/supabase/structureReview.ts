import { toEventStructure } from "@/domain/eventStructure";
import { STRUCTURE_TABLES, structureEditRows, tallyByEvent, type StructureCounts, type StructureTable } from "@/domain/structureReview";
import type { StructureReviewAdmin, StructureReviewEvent } from "@/ports/structureReview";
import { staffSession } from "./adminSession";

const COLUMNS: Record<StructureTable, string> = {
  timeline_items: "id, seq, occurred_at, actor, description, is_decision_point, source_page, status, qa_status",
  causes: "id, level, analyst, description, cause_tags, source_page, status, qa_status",
  actions: "id, term, description, due_text, status, qa_status",
  lessons: "id, text, cause_tags, status, qa_status",
};
const ORDER: Record<StructureTable, string> = { timeline_items: "seq", causes: "id", actions: "id", lessons: "id" };
const KEY = { timeline_items: "timeline", causes: "causes", actions: "actions", lessons: "lessons" } as const;

type Row = Record<string, unknown>;

function toEvent(e: Row, counts: StructureCounts): StructureReviewEvent {
  return {
    id: String(e.id),
    folder: typeof e.source_folder === "string" ? e.source_folder : null,
    eventDate: String(e.event_date ?? ""),
    unit: String(e.unit ?? ""),
    title: String(e.title ?? ""),
    eventPublished: e.status === "published",
    counts,
  };
}

/**
 * 구조화 표 4개 검수·게시. 스태프 세션으로 읽는다 (RLS: 스태프는 미게시 행도 읽음).
 * 게시·내리기는 DB 함수 review_structure(019) 한 번으로: 네 표 상태 + reviews 1행이 한 트랜잭션이다.
 */
export const supabaseStructureReview: StructureReviewAdmin = {
  async list() {
    const s = await staffSession();
    if (!s) return null;
    const [events, ...tables] = await Promise.all([
      s.supabase.from("events").select("id, source_folder, event_date, unit, title, status").order("event_date", { ascending: false }),
      ...STRUCTURE_TABLES.map((t) => s.supabase.from(t).select("event_id, status")),
    ]);
    if (events.error || tables.some((t) => t.error)) throw new Error("구조화 목록을 불러오지 못했어요");
    const counts = tallyByEvent(tables.flatMap((t) => (t.data as unknown[] | null) ?? []));
    return (events.data as Row[]).filter((e) => counts.has(String(e.id))).map((e) => toEvent(e, counts.get(String(e.id))!));
  },

  async detail(eventId) {
    const s = await staffSession();
    if (!s) return null;
    const [event, reviews, ...tables] = await Promise.all([
      s.supabase.from("events").select("id, source_folder, event_date, unit, title, status").eq("id", eventId).maybeSingle(),
      s.supabase
        .from("reviews")
        .select("decision, reason_code, comment, created_at, reviewer_id")
        .eq("target_type", "event_structure")
        .eq("target_id", eventId)
        .order("created_at", { ascending: false })
        .limit(50),
      ...STRUCTURE_TABLES.map((t) => s.supabase.from(t).select(COLUMNS[t]).eq("event_id", eventId).order(ORDER[t])),
    ]);
    if (event.error || reviews.error || tables.some((t) => t.error)) throw new Error("구조화 내용을 불러오지 못했어요");
    if (!event.data) return undefined;

    const all = STRUCTURE_TABLES.map((_, i) => (tables[i].data as unknown as Row[] | null) ?? []);
    const pick = (published: boolean) =>
      toEventStructure(
        Object.fromEntries(STRUCTURE_TABLES.map((t, i) => [KEY[t], all[i].filter((r) => (r.status === "published") === published)])),
      );
    const flat = all.flat();
    return {
      event: toEvent(event.data as Row, {
        pending: flat.filter((r) => r.status !== "published").length,
        published: flat.filter((r) => r.status === "published").length,
      }),
      pending: pick(false),
      published: pick(true),
      needsAttention: flat.some((r) => r.status !== "published" && r.qa_status !== "passed"),
      rows: structureEditRows(Object.fromEntries(STRUCTURE_TABLES.map((t, i) => [t, all[i]]))),
      history: (
        (reviews.data ?? []) as { decision: string; reason_code: string | null; comment: string | null; created_at: string; reviewer_id: string }[]
      ).map((h) => ({
        decision: h.decision,
        reasonCode: h.reason_code,
        comment: h.comment,
        createdAt: h.created_at,
        mine: h.reviewer_id === s.userId,
      })),
    };
  },

  async apply(eventId, action) {
    const s = await staffSession();
    if (!s) return { ok: false, reason: "denied" };
    const { data, error } = await s.supabase.rpc("review_structure", { p_event_id: eventId, p_action: action });
    if (!error && typeof data === "number") return { ok: true, changed: data };
    // 019가 아직 적용되지 않은 DB(PGRST202: 함수 없음)도 failed → 아무것도 바뀌지 않는다 (표를 따로 쓰는 옛 방식으로 돌아가지 않음)
    return { ok: false, reason: error?.code === "42501" ? "denied" : "failed" };
  },
};
