import { toEventStructure } from "@/domain/eventStructure";
import { STRUCTURE_TABLES, structureTransition, tallyByEvent, type StructureCounts, type StructureTable } from "@/domain/structureReview";
import type { StructureReviewAdmin, StructureReviewEvent } from "@/ports/structureReview";
import { staffSession } from "./adminSession";

const COLUMNS: Record<StructureTable, string> = {
  timeline_items: "seq, occurred_at, actor, description, is_decision_point, source_page, status, qa_status",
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
 * 구조화 표 4개 검수·게시. 스태프 세션으로 읽고 쓴다 (RLS: *_staff_write, reviews_staff_insert).
 * 표·권한·DB 함수를 늘리지 않는다. 표마다 따로 쓰므로 한 번에 묶이지는 않는다 → 실패하면 다시 실행한다.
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
    const [event, ...tables] = await Promise.all([
      s.supabase.from("events").select("id, source_folder, event_date, unit, title, status").eq("id", eventId).maybeSingle(),
      ...STRUCTURE_TABLES.map((t) => s.supabase.from(t).select(COLUMNS[t]).eq("event_id", eventId).order(ORDER[t])),
    ]);
    if (event.error || tables.some((t) => t.error)) throw new Error("구조화 내용을 불러오지 못했어요");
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
    };
  },

  async apply(eventId, action) {
    const s = await staffSession();
    if (!s) return { ok: false, reason: "denied" };
    const { from, to, decision } = structureTransition(action);
    let changed = 0;
    for (const table of STRUCTURE_TABLES) {
      const { data, error } = await s.supabase.from(table).update({ status: to }).eq("event_id", eventId).in("status", from).select("status");
      if (error) return { ok: false, reason: error.code === "42501" ? "denied" : "failed" };
      changed += data?.length ?? 0;
    }
    if (changed > 0) {
      // 누가 언제 게시·내렸는지 남긴다 (시나리오 검수와 같은 reviews 표)
      const { error } = await s.supabase
        .from("reviews")
        .insert({ target_type: "event_structure", target_id: eventId, reviewer_id: s.userId, decision });
      if (error) return { ok: false, reason: "failed" };
    }
    return { ok: true, changed };
  },
};
