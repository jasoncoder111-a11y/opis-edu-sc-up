/** 학습 통계 포트 (T6.7, /admin/stats). 권한·최소 표본·신호 판정은 DB(admin_learning_stats, 관리자만)가 한다. */
import type { ScenarioStat } from "@/domain/learningStats";

export interface LearningStatsReader {
  /** 관리자가 아니거나 로그인 전이면 null. 게시된 시나리오·장면의 집계만 (사용자 id 없음) */
  load(): Promise<ScenarioStat[] | null>;
}
