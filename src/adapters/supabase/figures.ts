import { toEventFigures, type FigureRow } from "@/domain/figure";
import type { FigureReader } from "@/ports/figureRepo";
import { createSupabaseServer } from "./server";

const BUCKET = "figures";
const URL_TTL_SECONDS = 60 * 60;

type SupabaseServer = NonNullable<Awaited<ReturnType<typeof createSupabaseServer>>>;

/** 비공개 버킷 그림의 서명 URL (1시간). Storage 정책상 figures 행이 보이는 사용자만 서명된다. 경로 → URL */
export async function signFigureUrls(supabase: SupabaseServer, paths: string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (paths.length === 0) return urls;
  const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(paths, URL_TTL_SECONDS);
  for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  return urls;
}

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
      .select("id, page, figure_no, caption, storage_path, rotation, status, qa_status, ai_description")
      .eq("event_id", event.id)
      .not("storage_path", "is", null)
      .order("page", { ascending: true });
    if (error || !rows?.length) return [];

    const figureRows = rows as FigureRow[];
    const urls = await signFigureUrls(supabase, figureRows.map((r) => r.storage_path));
    return toEventFigures(figureRows, urls);
  },
};
