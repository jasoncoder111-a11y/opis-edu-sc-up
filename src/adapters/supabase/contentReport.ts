import { parseUuid } from "@/domain/figureReview";
import type { ContentReporter } from "@/ports/contentReport";
import { createSupabaseServer } from "./server";

/**
 * 장면 신고: DB 함수 report_scene (027, security definer, 로그인한 본인 이름으로만·장면당 한 번·하루 20건).
 * 표에 직접 쓰지 않는다: 027 적용 전 DB에서는 함수가 없어(PGRST202) 신고만 failed로 끝난다.
 * 기록에는 오류 코드만 남긴다 (학습자가 쓴 글은 남기지 않음).
 */
export const supabaseContentReporter: ContentReporter = {
  async reportScene(sceneId, reason) {
    const uuid = parseUuid(sceneId);
    if (!uuid) return "failed";
    const supabase = await createSupabaseServer();
    if (!supabase) return "failed";
    const { data, error } = await supabase.rpc("report_scene", { p_scene_id: uuid, p_reason: reason });
    if (error) {
      if (error.code === "42501") return "signedOut";
      console.error(`[report] 장면 신고 저장 실패 code=${error.code}`);
      return "failed";
    }
    return data === "saved" || data === "duplicate" || data === "limit" ? data : "failed";
  },
};
