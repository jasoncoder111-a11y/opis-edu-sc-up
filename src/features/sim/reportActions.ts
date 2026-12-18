"use server";
import { contentReporter } from "@/composition.server";
import { normalizeReportReason, type ReportOutcome } from "@/domain/contentReport";

/** 결과 시트의 "이 문제 이상해요". 실패해도 던지지 않아 학습 화면은 그대로다 */
export async function reportScene(sceneId: unknown, reason: unknown): Promise<ReportOutcome> {
  if (!contentReporter || typeof sceneId !== "string") return "failed";
  try {
    return await contentReporter.reportScene(sceneId, normalizeReportReason(reason));
  } catch {
    return "failed";
  }
}
