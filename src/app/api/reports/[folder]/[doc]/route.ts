/**
 * 검수 화면 원문 PDF (T6.3, 05_UXUI 5.9 "좌측 원문 PDF 뷰어"). GitHub 주소는 iframe에 넣을 수 없어 같은 출처로 내준다.
 * 얇은 스트리밍 프록시: 사건 폴더·문서를 저장소 사건 목록(repoEvents)과 대조하고(요청 글자로 경로를 만들지 않음),
 * 원본(raw, domain/reportViewer REPORTS_RAW_BASE)을 서버에서 받아 본문을 그대로 흘려보낸다. 함수에 PDF를 싣지 않는다.
 * 비공개 버킷 documents(T1.8)에 올린 파일이 있으면 그 서명 URL에서 받고, 없으면 저장소 원본에서 받는다(pickReportSource).
 * 서버(Supabase) 모드에서는 스태프만, 로컬(체험) 모드는 누구나(어차피 공개 저장소 파일). 목록 밖·권한 없음·원본 404는 본문 없는 404.
 */
import { proxyReportPdf } from "@/adapters/repo/reportPdf";
import { repoEvents } from "@/composition";
import { reportDocumentSigner, scenarioReview } from "@/composition.server";
import { pickReportSource } from "@/domain/reportSource";
import { parseReportDoc, reportDocFile, reportRawUrl } from "@/domain/reportViewer";

function decoded(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

const empty = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(_req: Request, ctx: RouteContext<"/api/reports/[folder]/[doc]">) {
  const { folder, doc: rawDoc } = await ctx.params;
  const doc = parseReportDoc(rawDoc);
  const event = repoEvents.find((e) => e.id === folder || e.id === decoded(folder));
  const file = event && doc ? reportDocFile(event.files, doc) : null;
  if (!event || !doc || !file) return empty(404);
  if (scenarioReview && !(await scenarioReview.isStaff())) return empty(404);
  const signed = reportDocumentSigner ? await reportDocumentSigner(event.id, doc).catch(() => null) : null;
  const result = await proxyReportPdf(pickReportSource(signed, reportRawUrl(event, file)).url, file);
  return result.ok ? result.response : empty(result.status);
}
