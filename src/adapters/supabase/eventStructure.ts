import { toEventStructure } from "@/domain/eventStructure";
import type { EventStructureReader } from "@/ports/eventStructure";
import { createSupabaseServer } from "./server";

/**
 * 게시된 구조화 내용 읽기. RLS가 학습자에게는 게시 사건의 게시 행만 보여 주지만,
 * 스태프는 초안도 읽을 수 있으므로 status = 'published'를 직접 건다 (학습 화면에 초안이 섞이지 않게).
 */
export const supabaseEventStructureReader: EventStructureReader = {
  async getPublished(eventId) {
    const supabase = await createSupabaseServer();
    if (!supabase) return null;
    const { data: auth } = await supabase.auth.getClaims();
    if (!auth?.claims?.sub) return null;

    const { data: event, error: eventError } = await supabase
      .from("events")
      .select("id")
      .eq("source_folder", eventId)
      .eq("status", "published")
      .maybeSingle();
    if (eventError) return null;
    if (!event) return toEventStructure({});

    const published = (table: string, columns: string) =>
      supabase.from(table).select(columns).eq("event_id", event.id).eq("status", "published");
    const [timeline, causes, actions, lessons] = await Promise.all([
      published("timeline_items", "seq, occurred_at, actor, description, is_decision_point, source_page").order("seq"),
      published("causes", "id, level, analyst, description, cause_tags, source_page").order("id"),
      published("actions", "id, term, description, due_text").order("id"),
      published("lessons", "id, text, cause_tags").order("id"),
    ]);
    if (timeline.error || causes.error || actions.error || lessons.error) return null;
    return toEventStructure({ timeline: timeline.data, causes: causes.data, actions: actions.data, lessons: lessons.data });
  },
};
