import type { ChoicePicks } from "@/domain/peerStats";
import type { PeerChoiceStats } from "@/ports/peerStats";
import { createSupabaseServer } from "./server";

async function session() {
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ? supabase : null;
}

/**
 * 기록은 record_scene_answer(choice), 읽기는 scene_choice_stats(scene) (마이그레이션 028, 둘 다 security definer).
 * 남의 응답 행은 읽지 않고 선택지별 수만 받는다.
 */
export const supabasePeerChoiceStats: PeerChoiceStats = {
  async record(choiceId) {
    const supabase = await session();
    if (!supabase) return false;
    const { error } = await supabase.rpc("record_scene_answer", { p_choice_id: choiceId });
    // 028 적용 전 DB면 함수가 없다 → 기록 없이 넘어간다 (통계는 표본 부족으로 보이지 않음)
    if (error) console.error(`[peer-stats] 선택 기록 실패 code=${error.code}`);
    return !error;
  },
  async read(sceneId) {
    const supabase = await session();
    if (!supabase) return [];
    const { data, error } = await supabase.rpc("scene_choice_stats", { p_scene_id: sceneId });
    if (error || !Array.isArray(data)) return [];
    return (data as Record<string, unknown>[]).map(
      (r): ChoicePicks => ({ choiceId: String(r.choice_id ?? ""), picks: typeof r.picks === "number" ? r.picks : 0 }),
    );
  },
};
