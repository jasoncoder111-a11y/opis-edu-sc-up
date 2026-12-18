/**
 * 보고서 보기가 PDF를 읽을 주소 (T1.8, 04_TRD `/api/documents/[folder]/[doc]`).
 * 사건 폴더·문서를 저장소 사건 목록과 대조한 뒤(요청 글자로 경로를 만들지 않음), 사용자 세션으로 비공개 버킷 documents의
 * 짧은 서명 URL을 만들어 `{ url, from: "storage" }`로 돌려준다. 서명할 수 없으면(로컬 모드·아직 안 올림·DB에 없음·
 * 학습자의 미게시 사건) 지금처럼 공개 저장소 원본 주소 `{ url, from: "repo" }`. 목록 밖은 본문 없는 404.
 */
import { repoEvents } from "@/composition";
import { reportDocumentSigner } from "@/composition.server";
import { isReportDocument, reportSourceUrl } from "@/domain/event";
import { sourceFile } from "@/domain/provenance";
import { pickReportSource } from "@/domain/reportSource";

function decoded(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(_req: Request, ctx: RouteContext<"/api/documents/[folder]/[doc]">) {
  const { folder, doc } = await ctx.params;
  const event = repoEvents.find((e) => e.id === folder || e.id === decoded(folder));
  const file = event && isReportDocument(doc) ? sourceFile(event.files, doc) : undefined;
  if (!event || !file || !isReportDocument(doc)) return new Response(null, { status: 404, headers: NO_STORE });
  const signed = reportDocumentSigner ? await reportDocumentSigner(event.id, doc).catch(() => null) : null;
  return Response.json(pickReportSource(signed, reportSourceUrl(event, file)), { headers: NO_STORE });
}
