/** 장면 신고 "이 문제 이상해요" (T3.7, 05_UXUI 5.4). 글은 선택이고 DB 함수 report_scene(027)과 같은 길이까지만 받는다. */
export const REPORT_REASON_MAX = 300;

/** saved 저장 · duplicate 이미 신고한 장면 · limit 하루 한도 · signedOut 로그인 필요 · failed 그 밖(027 적용 전 포함) */
export type ReportOutcome = "saved" | "duplicate" | "limit" | "signedOut" | "failed";

/** 앞뒤 공백을 빼고, 비었거나 글이 아니면 null */
export function normalizeReportReason(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  return raw.trim().slice(0, REPORT_REASON_MAX).trim() || null;
}

const MESSAGES: Record<ReportOutcome, string> = {
  saved: "알려 주셔서 고마워요. 검수할 때 확인할게요.",
  duplicate: "이미 알려 주신 문제예요. 검수할 때 확인할게요.",
  limit: "오늘은 더 보낼 수 없어요. 내일 다시 알려 주세요.",
  signedOut: "로그인이 풀렸어요. 다시 로그인한 뒤 알려 주세요.",
  failed: "지금은 보내지 못했어요. 학습은 그대로 이어갈 수 있어요. 잠시 후 다시 시도해 주세요.",
};

export function reportMessage(outcome: ReportOutcome): string {
  return MESSAGES[outcome];
}

/** 더 보낼 것이 없는 결과 (입력란을 닫는다). 나머지는 쓴 글을 두고 다시 보낼 수 있게 한다 */
export function isReportSettled(outcome: ReportOutcome): boolean {
  return outcome === "saved" || outcome === "duplicate";
}
