/** RAG Q&A 서버 라우트 (T4.1, 04_TRD 7절·10절). 판단은 features/rag/ragRequest.ts, 조립은 composition.server.ts */
import { after } from "next/server";
import { aiUsageWriter, authReader, ragCache, ragDeps, ragEventId, ragQuota } from "@/composition.server";
import { emptyUsageLog, hasUsage } from "@/domain/aiCallLog";
import { handleRagRequest } from "@/features/rag/ragRequest";

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const log = emptyUsageLog();
  const { status, body: reply } = await handleRagRequest(
    { auth: authReader, rag: ragDeps(), quota: ragQuota, cache: ragCache(), resolveEvent: ragEventId, log },
    body,
  );
  // 호출 기록·캐시 적중은 응답을 보낸 뒤 저장한다 (T6.5): 답변을 늦추지 않고, 실패해도 답변에 영향이 없다
  const writer = aiUsageWriter();
  if (writer && hasUsage(log)) after(() => writer.write(log));
  return Response.json(reply, { status, headers: { "Cache-Control": "no-store" } });
}
