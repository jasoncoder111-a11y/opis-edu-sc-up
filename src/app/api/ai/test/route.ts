/**
 * AI 프로필 연결 테스트 (T6.4, 04_TRD 8절·10절). POST {profileId} → {ok, latencyMs, model | code, message}.
 * 관리자만(세션 검사, 아니면 403). 키는 서버에서 Vault로만 읽고 응답에 넣지 않는다. 로컬 모드는 404.
 */
import { aiProfileAdmin } from "@/composition.server";
import { parseUuid } from "@/domain/figureReview";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (!aiProfileAdmin) return Response.json({ ok: false, code: "local", message: "서버(Supabase) 연결 후에 쓸 수 있어요" }, { status: 404, headers: NO_STORE });
  const body: unknown = await request.json().catch(() => null);
  const profileId = parseUuid(typeof body === "object" && body !== null ? (body as Record<string, unknown>).profileId : null);
  if (!profileId) return Response.json({ ok: false, code: "bad_request", message: "잘못된 요청이에요" }, { status: 400, headers: NO_STORE });
  const report = await aiProfileAdmin.testConnection(profileId);
  const status = report.ok ? 200 : report.code === "denied" ? 403 : report.code === "not_found" ? 404 : 200;
  return Response.json(report, { status, headers: NO_STORE });
}
