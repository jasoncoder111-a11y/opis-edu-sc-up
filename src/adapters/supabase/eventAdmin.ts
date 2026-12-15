import { parseEventStatus } from "@/domain/eventAdmin";
import type { CauseAnalyst, CauseLevel } from "@/domain/eventStructure";
import { isCauseTag } from "@/domain/scenario";
import type { AdminEventCause, AdminEventItem, AdminEventLesson, EventAdmin, EventAdminWriteResult } from "@/ports/eventAdmin";
import { adminSession } from "./adminSession";

const EVENT_COLUMNS = "id, source_folder, event_date, unit, title, ines_grade, safety_culture_upgrade, status";
const LEVEL_ORDER: CauseLevel[] = ["direct", "contributing", "root"];

type Row = Record<string, unknown>;

export function toAdminEvent(r: Row): AdminEventItem {
  return {
    id: String(r.id),
    folder: typeof r.source_folder === "string" ? r.source_folder : null,
    eventDate: String(r.event_date ?? ""),
    unit: String(r.unit ?? ""),
    title: String(r.title ?? ""),
    inesGrade: typeof r.ines_grade === "number" ? r.ines_grade : 0,
    safetyCultureUpgrade: r.safety_culture_upgrade === true,
    status: parseEventStatus(r.status) ?? "draft",
  };
}

/** causes 행 → 화면용. 모양이 다른 행은 버리고, 직접 → 기여 → 근본 순 */
export function toAdminCauses(rows: Row[]): AdminEventCause[] {
  return rows
    .filter((r) => LEVEL_ORDER.includes(r.level as CauseLevel) && typeof r.description === "string")
    .map((r) => ({
      id: String(r.id),
      level: r.level as CauseLevel,
      analyst: (r.analyst === "kins" ? "kins" : "operator") as CauseAnalyst,
      description: r.description as string,
      tags: Array.isArray(r.cause_tags) ? r.cause_tags.filter(isCauseTag) : [],
      published: r.status === "published",
    }))
    .sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level));
}

/** lessons 행 → 화면용. 글이 없는 행은 버린다 (순서는 DB 조회 순) */
export function toAdminLessons(rows: Row[]): AdminEventLesson[] {
  return rows
    .filter((r) => typeof r.text === "string")
    .map((r) => ({
      id: String(r.id),
      text: r.text as string,
      tags: Array.isArray(r.cause_tags) ? r.cause_tags.filter(isCauseTag) : [],
      published: r.status === "published",
    }));
}

function writeResult(error: { code?: string } | null, rows: unknown[] | null): EventAdminWriteResult {
  if (error) return { ok: false, reason: error.code === "42501" ? "denied" : "failed" };
  return rows && rows.length > 0 ? { ok: true } : { ok: false, reason: "notFound" };
}

/**
 * 사건 관리 (T6.2). 관리자 세션으로만 읽고 쓴다 (서비스 롤 키 없음).
 * 기존 RLS(events_staff_write·causes_staff_write)와 표 권한으로 충분해 마이그레이션은 없다.
 * 쓰는 열은 events.safety_culture_upgrade·events.status·causes.cause_tags·lessons.cause_tags 넷뿐이다.
 * 게시를 내리면 DB 트리거(015 events_clear_rag_cache)가 RAG 답변 캐시를 비운다.
 */
export const supabaseEventAdmin: EventAdmin = {
  async list(filter) {
    const supabase = await adminSession();
    if (!supabase) return null;
    let q = supabase
      .from("events")
      .select(EVENT_COLUMNS)
      .order("event_date", { ascending: false })
      .order("opis_event_seqn", { ascending: false, nullsFirst: false });
    if (filter.status) q = q.eq("status", filter.status);
    if (filter.grade !== null) q = q.eq("ines_grade", filter.grade);
    const { data, error } = await q;
    if (error) throw new Error("사건 목록을 불러오지 못했어요");
    return (data as Row[]).map(toAdminEvent);
  },

  async detail(eventId) {
    const supabase = await adminSession();
    if (!supabase) return null;
    const [event, causes, lessons] = await Promise.all([
      supabase.from("events").select(EVENT_COLUMNS).eq("id", eventId).maybeSingle(),
      supabase.from("causes").select("id, level, analyst, description, cause_tags, status").eq("event_id", eventId).order("id"),
      supabase.from("lessons").select("id, text, cause_tags, status").eq("event_id", eventId).order("id"),
    ]);
    if (event.error || causes.error || lessons.error) throw new Error("사건을 불러오지 못했어요");
    if (!event.data) return undefined;
    return {
      ...toAdminEvent(event.data as Row),
      causes: toAdminCauses((causes.data as Row[] | null) ?? []),
      lessons: toAdminLessons((lessons.data as Row[] | null) ?? []),
    };
  },

  async setSafetyCulture(eventId, value) {
    const supabase = await adminSession();
    if (!supabase) return { ok: false, reason: "denied" };
    const { data, error } = await supabase.from("events").update({ safety_culture_upgrade: value }).eq("id", eventId).select("id");
    return writeResult(error, data);
  },

  async setStatus(eventId, from, to) {
    const supabase = await adminSession();
    if (!supabase) return { ok: false, reason: "denied" };
    const { data, error } = await supabase
      .from("events")
      .update({ status: to })
      .eq("id", eventId)
      .eq("status", from)
      .select("id");
    return writeResult(error, data);
  },

  async setCauseTags(causeId, tags) {
    const supabase = await adminSession();
    if (!supabase) return { ok: false, reason: "denied" };
    const { data, error } = await supabase.from("causes").update({ cause_tags: tags }).eq("id", causeId).select("id");
    return writeResult(error, data);
  },

  async setLessonTags(lessonId, tags) {
    const supabase = await adminSession();
    if (!supabase) return { ok: false, reason: "denied" };
    const { data, error } = await supabase.from("lessons").update({ cause_tags: tags }).eq("id", lessonId).select("id");
    return writeResult(error, data);
  },
};
