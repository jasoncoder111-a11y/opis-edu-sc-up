/**
 * 검수 화면 원문 PDF (T6.3, 05_UXUI 5.9 "좌측 원문 PDF 뷰어"). 저장소 data/reports/의 PDF를 같은 출처로 내준다
 * (GitHub 주소는 iframe에 넣을 수 없다). 파일 경로는 저장소 사건 목록(repoEvents)에서만 만들고 요청 글자로 만들지 않는다.
 * 서버(Supabase) 모드에서는 스태프만, 로컬(체험) 모드는 누구나(어차피 공개 저장소 파일). 그 밖은 본문 없는 404.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { repoEvents } from "@/composition";
import { scenarioReview } from "@/composition.server";
import { parseReportDoc, reportDocFile, reportFileSegments } from "@/domain/reportViewer";

function decoded(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

const notFound = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_req: Request, ctx: RouteContext<"/api/reports/[folder]/[doc]">) {
  const { folder, doc: rawDoc } = await ctx.params;
  const doc = parseReportDoc(rawDoc);
  const event = repoEvents.find((e) => e.id === folder || e.id === decoded(folder));
  const file = event && doc ? reportDocFile(event.files, doc) : null;
  if (!event || !file) return notFound();
  if (scenarioReview && !(await scenarioReview.isStaff())) return notFound();
  const body = await readFile(path.join(process.cwd(), "data", "reports", ...reportFileSegments(event, file))).catch(() => null);
  if (!body) return notFound();
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file)}`,
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
