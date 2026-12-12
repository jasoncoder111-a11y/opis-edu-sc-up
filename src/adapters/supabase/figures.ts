import { toEventFigures, type FigureRow } from "@/domain/figure";
import type { FigureReader } from "@/ports/figureRepo";
import { createSupabaseServer } from "./server";

const BUCKET = "figures";
const URL_TTL_SECONDS = 60 * 60;

export const supabaseFigureReader: FigureReader = {
  async listEventFigures(opisEventSeqn) {
    const supabase = await createSupabaseServer();
    if (!supabase) return null;
    const { data: auth } = await supabase.auth.getClaims();
    if (!auth?.claims?.sub) return null;

    const { data: event } = await supabase
      .from("events")
      .select("id")
      .eq("opis_event_seqn", opisEventSeqn)
      .maybeSingle();
    if (!event) return [];

    const { data: rows, error } = await supabase
      .from("figures")
      .select("id, page, figure_no, caption, storage_path, rotation, status, qa_status")
      .eq("event_id", event.id)
      .not("storage_path", "is", null)
      .order("page", { ascending: true });
    if (error || !rows?.length) return [];

    const figureRows = rows as FigureRow[];
    const { data: signed } = await supabase.storage
      .from(BUCKET)
      .createSignedUrls(figureRows.map((r) => r.storage_path), URL_TTL_SECONDS);
    const urls = new Map<string, string>();
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
    return toEventFigures(figureRows, urls);
  },
};
