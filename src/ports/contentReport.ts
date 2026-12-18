import type { ReportOutcome } from "@/domain/contentReport";

/** 학습자의 장면 신고 (T3.7). 예외를 던지지 않고 결과로 알린다 */
export interface ContentReporter {
  reportScene(sceneId: string, reason: string | null): Promise<ReportOutcome>;
}
