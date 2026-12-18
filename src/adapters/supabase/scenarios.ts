import { parseUuid } from "@/domain/figureReview";
import { toScenario, type ScenarioRow } from "@/domain/scenarioRow";
import type { Scenario } from "@/domain/scenario";
import { deriveSceneCauseTags, type CauseEvidence } from "@/domain/sceneCauseTags";
import type { PublishedScenarioSource } from "@/ports/contentRepo";
import { createSupabaseServer } from "./server";

const COLUMNS = `id, job_mode, title, summary, difficulty, status, qa_status, reviewed_at, cause_chain, lessons,
  events!inner(id, source_folder),
  scenes(id, seq, clock_label, narrative, question, visible_info,
    choices(id, seq, label, is_best, outcome_text, why_plausible, missed_cues, correct_action, citations))`;

async function session() {
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ? supabase : null;
}

type Supabase = NonNullable<Awaited<ReturnType<typeof session>>>;

/**
 * 장면 원인유형 태그(배지 진척, T5.3)를 사건의 게시된 원인 행(cause_tags·source_page)에서 계산해 붙인다.
 * 콘텐츠 행은 바꾸지 않는다. 원인을 읽지 못하면 태그 없이 시나리오만 돌려준다 (학습은 그대로).
 */
async function withCauseTags(supabase: Supabase, rows: unknown[]): Promise<Scenario[]> {
  const typed = rows as ScenarioRow[];
  const eventIds = [...new Set(typed.map((r) => r.events?.id).filter((id): id is string => !!id))];
  const byEvent = new Map<string, CauseEvidence[]>();
  if (eventIds.length) {
    const { data, error } = await supabase
      .from("causes")
      .select("event_id, cause_tags, source_page")
      .in("event_id", eventIds)
      .eq("status", "published");
    if (!error) {
      for (const c of (data ?? []) as { event_id: string; cause_tags: unknown; source_page: unknown }[]) {
        const list = byEvent.get(c.event_id) ?? [];
        list.push({
          tags: Array.isArray(c.cause_tags) ? c.cause_tags.filter((t): t is string => typeof t === "string") : [],
          page: typeof c.source_page === "number" ? c.source_page : null,
        });
        byEvent.set(c.event_id, list);
      }
    }
  }
  const out: Scenario[] = [];
  for (const r of typed) {
    const s = toScenario(r);
    if (s) out.push(deriveSceneCauseTags(s, byEvent.get(r.events?.id ?? "") ?? []));
  }
  return out;
}

/** 게시된 시나리오 읽기: 로그인 사용자 권한(RLS: 게시 사건의 게시 시나리오·장면·선택지만). */
export const supabaseScenarioReader: PublishedScenarioSource = {
  async listPublished(filter) {
    const supabase = await session();
    if (!supabase) return null;
    let q = supabase.from("scenarios").select(COLUMNS).eq("status", "published");
    if (filter?.eventId) q = q.eq("events.source_folder", filter.eventId);
    const { data, error } = await q.order("job_mode", { ascending: true });
    return error ? null : withCauseTags(supabase, data);
  },

  async getPublished(id) {
    const uuid = parseUuid(id);
    if (!uuid) return undefined;
    const supabase = await session();
    if (!supabase) return null;
    const { data, error } = await supabase.from("scenarios").select(COLUMNS).eq("id", uuid).eq("status", "published").maybeSingle();
    if (error) return null;
    return data ? ((await withCauseTags(supabase, [data]))[0] ?? undefined) : undefined;
  },
};
