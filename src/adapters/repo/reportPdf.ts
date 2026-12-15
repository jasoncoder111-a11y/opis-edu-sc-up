/**
 * 원문 PDF 원본(raw) 받아 흘려보내기 (T6.3 검수 화면 PDF 뷰어). 서버 라우트 /api/reports/[folder]/[doc]만 쓴다.
 * 함수에 PDF를 싣지 않고(배포 크기) 요청마다 원본을 받아 본문을 그대로 스트리밍한다.
 */
export type ReportPdfResult = { ok: true; response: Response } | { ok: false; status: 404 | 502 };

export async function proxyReportPdf(rawUrl: string, file: string, fetchImpl: typeof fetch = fetch): Promise<ReportPdfResult> {
  const upstream = await fetchImpl(rawUrl, { cache: "no-store" }).catch(() => null);
  if (!upstream) return { ok: false, status: 502 };
  if (upstream.status === 404) return { ok: false, status: 404 };
  if (!upstream.ok || !upstream.body) return { ok: false, status: 502 };
  const headers = new Headers({
    "Content-Type": "application/pdf",
    "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file)}`,
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  });
  const length = upstream.headers.get("content-length");
  if (length) headers.set("Content-Length", length);
  return { ok: true, response: new Response(upstream.body, { status: 200, headers }) };
}
