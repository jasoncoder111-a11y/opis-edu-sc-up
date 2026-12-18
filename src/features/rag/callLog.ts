/**
 * 모델 호출 하나를 재고 기록에 한 줄 더한다 (T6.5, 04_TRD 8절). 기록은 메모리에만 쌓고, 저장은 라우트가 응답 뒤에 한다.
 * 기록이 없으면(log 없음) 그냥 부른다. 질문·답변·응답 본문은 기록에 넣지 않는다: 용도·성공/오류·지연·토큰 수·오류 코드뿐.
 */
import type { AiCallEntry, AiCallPurpose, AiTokenUsage, AiUsageLog } from "@/domain/aiCallLog";
import type { Result } from "@/domain/result";

const now = (): number => performance.now();

export async function timedCall<T extends { usage?: AiTokenUsage }>(
  log: AiUsageLog | undefined,
  purpose: AiCallPurpose,
  call: () => Promise<Result<T>>,
  clock: () => number = now,
): Promise<{ result: Result<T>; entry: AiCallEntry | null }> {
  if (!log) return { result: await call(), entry: null };
  const started = clock();
  const result = await call();
  const latencyMs = Math.max(0, Math.round(clock() - started));
  const entry: AiCallEntry = result.ok
    ? { purpose, status: "ok", latencyMs, tokensIn: result.value.usage?.tokensIn ?? null, tokensOut: result.value.usage?.tokensOut ?? null, error: null }
    : { purpose, status: "error", latencyMs, tokensIn: null, tokensOut: null, error: result.code };
  log.calls.push(entry);
  return { result, entry };
}

/** 답은 왔지만 인용 검증에 떨어진 호출: 오류로 센다 (화면에 쓸 수 없는 답이었다) */
export function markBadCitation(entry: AiCallEntry | null): void {
  if (!entry) return;
  entry.status = "error";
  entry.error = "bad_citation";
}
