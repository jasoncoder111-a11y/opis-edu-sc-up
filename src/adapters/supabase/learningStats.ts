import { groupLearningStats } from "@/domain/learningStats";
import type { LearningStatsReader } from "@/ports/learningStats";
import { adminSession } from "./adminSession";

/**
 * DB 함수 admin_learning_stats(security definer, 관리자만, 마이그레이션 032)를 사용자 세션으로 읽는다 (서비스 롤 키 없음).
 * 집계만 받는다: 사용자 id·신고 글은 함수가 돌려주지 않는다.
 */
export const supabaseLearningStats: LearningStatsReader = {
  async load() {
    const supabase = await adminSession();
    if (!supabase) return null;
    const { data, error } = await supabase.rpc("admin_learning_stats");
    if (!error) return groupLearningStats((data ?? []) as Record<string, unknown>[]);
    // 그 사이 관리자에서 내려간 경우
    if (error.code === "42501") return null;
    // 032 적용 전 DB(PGRST202: 함수 없음)·그 밖 오류
    throw new Error(error.code === "PGRST202" ? "학습 통계 기능이 아직 DB에 적용되지 않았어요" : "학습 통계를 불러오지 못했어요");
  },
};
