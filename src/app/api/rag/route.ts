/** RAG Q&A 서버 라우트 (T4.1, 04_TRD 7절·10절). 판단은 features/rag/ragRequest.ts, 조립은 composition.server.ts */
import { authReader, ragDeps } from "@/composition.server";
import { handleRagRequest } from "@/features/rag/ragRequest";

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const { status, body: reply } = await handleRagRequest({ auth: authReader, rag: ragDeps() }, body);
  return Response.json(reply, { status, headers: { "Cache-Control": "no-store" } });
}
