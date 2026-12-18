import { toRotation } from "@/domain/figure";
import {
  clampPage,
  FIGURE_STATUSES,
  figureStatusPatch,
  parseFigureStatus,
  pageRange,
  totalCount,
  type FigureStatusCounts,
} from "@/domain/figureReview";
import type { FigureReviewAdmin, FigureReviewEvent, FigureReviewWriteResult } from "@/ports/figureReview";
import { adminSession } from "./adminSession";
import { signFigureUrls } from "./figures";

interface ReviewRow {
  id: string;
  event_id: string;
  page: number | null;
  figure_no: string | null;
  caption: string | null;
  ai_caption: string | null;
  ai_description: string | null;
  storage_path: string | null;
  rotation: number | null;
  status: string;
  qa_status: string | null;
}

function writeResult(error: { code?: string } | null, rows: unknown[] | null): FigureReviewWriteResult {
  if (!error) return { ok: true, changed: rows?.length ?? 0 };
  if (error.code === "42501") return { ok: false, reason: "denied" };
  return { ok: false, reason: "failed" };
}

/** figures 표 검수·게시 (RLS: 스태프만 초안 읽기·상태 변경). 관리자 세션으로만 읽고 쓴다. */
export const supabaseFigureReview: FigureReviewAdmin = {
  async load(filter) {
    const supabase = await adminSession();
    if (!supabase) return null;

    const countQuery = (status: string) => {
      let q = supabase.from("figures").select("id", { count: "exact", head: true }).eq("status", status);
      if (filter.eventId) q = q.eq("event_id", filter.eventId);
      return q;
    };
    const [eventsRes, unreviewedRes, ...countRes] = await Promise.all([
      supabase.from("events").select("id, event_date, unit, title, status, figures(count)").order("event_date", { ascending: false }),
      countQuery("published").neq("qa_status", "passed"),
      ...FIGURE_STATUSES.map(countQuery),
    ]);
    if (eventsRes.error || unreviewedRes.error || countRes.some((r) => r.error)) throw new Error("그림 목록을 불러오지 못했어요");

    const events: FigureReviewEvent[] = eventsRes.data
      .map((e) => ({
        id: e.id as string,
        eventDate: e.event_date as string,
        unit: e.unit as string,
        title: e.title as string,
        eventPublished: e.status === "published",
        figureCount: ((e.figures as { count: number }[] | null)?.[0]?.count ?? 0) as number,
      }))
      .filter((e) => e.figureCount > 0);

    const counts = Object.fromEntries(FIGURE_STATUSES.map((s, i) => [s, countRes[i].count ?? 0])) as FigureStatusCounts;
    const total = filter.status ? counts[filter.status] : totalCount(counts);
    const page = clampPage(filter.page, total);
    const { from, to } = pageRange(page);

    let q = supabase
      .from("figures")
      .select("id, event_id, page, figure_no, caption, ai_caption, ai_description, storage_path, rotation, status, qa_status")
      .order("event_id", { ascending: true })
      .order("page", { ascending: true, nullsFirst: false })
      .order("id", { ascending: true })
      .range(from, to);
    if (filter.eventId) q = q.eq("event_id", filter.eventId);
    if (filter.status) q = q.eq("status", filter.status);
    const { data, error } = await q;
    if (error) throw new Error("그림 목록을 불러오지 못했어요");

    const rows = data as ReviewRow[];
    const urls = await signFigureUrls(
      supabase,
      rows.map((r) => r.storage_path).filter((p): p is string => !!p),
    );
    return {
      events,
      counts,
      unreviewedPublished: unreviewedRes.count ?? 0,
      total,
      page,
      items: rows.map((r) => ({
        id: r.id,
        eventId: r.event_id,
        page: r.page,
        figureNo: r.figure_no,
        caption: r.caption,
        aiCaption: r.ai_caption,
        aiAlt: r.ai_description,
        status: parseFigureStatus(r.status) ?? "draft",
        qaPassed: r.qa_status === "passed",
        rotation: toRotation(r.rotation),
        url: r.storage_path ? (urls.get(r.storage_path) ?? null) : null,
      })),
    };
  },

  async setStatus(figureId, status) {
    const supabase = await adminSession();
    if (!supabase) return { ok: false, reason: "denied" };
    const { data, error } = await supabase.from("figures").update(figureStatusPatch(status)).eq("id", figureId).select("id");
    return writeResult(error, data);
  },

  async publishEvent(eventId) {
    const supabase = await adminSession();
    if (!supabase) return { ok: false, reason: "denied" };
    const { data, error } = await supabase
      .from("figures")
      .update(figureStatusPatch("published"))
      .eq("event_id", eventId)
      .or("status.neq.published,qa_status.neq.passed")
      .select("id");
    return writeResult(error, data);
  },
};
