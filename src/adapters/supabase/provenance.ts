import { parseUuid } from "@/domain/figureReview";
import { toProvenance } from "@/domain/provenance";
import type { ProvenanceReader } from "@/ports/provenance";
import { createSupabaseServer } from "./server";

const COLUMNS = "model, profile_name, models_used, generated_at, source_refs, qa_iterations, qa_scores";

async function session() {
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ? supabase : null;
}

type Client = NonNullable<Awaited<ReturnType<typeof session>>>;

/** 대상의 가장 최근 출처 1행 (파이프라인 재적재 때 대상별로 지우고 다시 넣는다) */
async function latest(supabase: Client, targetType: string, targetId: string) {
  const { data, error } = await supabase
    .from("ai_provenance")
    .select(COLUMNS)
    .eq("target_type", targetType)
    .eq("target_id", targetId)
    .order("generated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return error || !data ? null : toProvenance(data);
}

/**
 * ai_provenance는 로그인 사용자 읽기 정책(05_rls)이 이미 있다. 표 권한은 늘리지 않고,
 * 게시된 대상인지 먼저 확인한 뒤에만 읽는다 (스태프 세션도 초안 출처가 학습 화면에 섞이지 않게).
 * qa_runs(스태프 전용)는 읽지 않는다: 패널 점수는 ai_provenance.qa_scores(최종 회차)를 쓴다.
 */
export const supabaseProvenanceReader: ProvenanceReader = {
  async forScenario(scenarioId) {
    const uuid = parseUuid(scenarioId);
    if (!uuid) return null;
    const supabase = await session();
    if (!supabase) return null;
    const { data, error } = await supabase.from("scenarios").select("id").eq("id", uuid).eq("status", "published").maybeSingle();
    if (error || !data) return null;
    return latest(supabase, "scenario", uuid);
  },

  async forEventStructure(eventId) {
    const supabase = await session();
    if (!supabase) return null;
    const { data, error } = await supabase
      .from("events")
      .select("id")
      .eq("source_folder", eventId)
      .eq("status", "published")
      .maybeSingle();
    if (error || !data) return null;
    // 게시된 구조화 행이 하나라도 있을 때만 (초안만 있는 사건의 출처는 보이지 않는다)
    const published = await Promise.all(
      ["timeline_items", "causes", "actions", "lessons"].map((t) =>
        supabase.from(t).select("id", { count: "exact", head: true }).eq("event_id", data.id).eq("status", "published"),
      ),
    );
    if (!published.some((r) => !r.error && (r.count ?? 0) > 0)) return null;
    return latest(supabase, "event_structure", data.id);
  },
};
