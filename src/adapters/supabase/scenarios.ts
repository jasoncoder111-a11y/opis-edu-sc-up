import { parseUuid } from "@/domain/figureReview";
import { toScenario, type ScenarioRow } from "@/domain/scenarioRow";
import type { Scenario } from "@/domain/scenario";
import type { PublishedScenarioSource } from "@/ports/contentRepo";
import { createSupabaseServer } from "./server";

const COLUMNS = `id, job_mode, title, summary, difficulty, status, qa_status, reviewed_at, cause_chain, lessons,
  events!inner(source_folder),
  scenes(id, seq, clock_label, narrative, question, visible_info,
    choices(id, seq, label, is_best, outcome_text, why_plausible, missed_cues, correct_action, citations))`;

async function session() {
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ? supabase : null;
}

function toScenarios(rows: unknown[]): Scenario[] {
  return (rows as ScenarioRow[]).map(toScenario).filter((s): s is Scenario => s !== null);
}

/** 게시된 시나리오 읽기: 로그인 사용자 권한(RLS: 게시 사건의 게시 시나리오·장면·선택지만). */
export const supabaseScenarioReader: PublishedScenarioSource = {
  async listPublished(filter) {
    const supabase = await session();
    if (!supabase) return null;
    let q = supabase.from("scenarios").select(COLUMNS).eq("status", "published");
    if (filter?.eventId) q = q.eq("events.source_folder", filter.eventId);
    const { data, error } = await q.order("job_mode", { ascending: true });
    return error ? null : toScenarios(data);
  },

  async getPublished(id) {
    const uuid = parseUuid(id);
    if (!uuid) return undefined;
    const supabase = await session();
    if (!supabase) return null;
    const { data, error } = await supabase.from("scenarios").select(COLUMNS).eq("id", uuid).eq("status", "published").maybeSingle();
    if (error) return null;
    return data ? (toScenarios([data])[0] ?? undefined) : undefined;
  },
};
