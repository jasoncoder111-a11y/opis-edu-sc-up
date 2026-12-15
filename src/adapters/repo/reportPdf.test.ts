import { describe, expect, it, vi } from "vitest";
import { proxyReportPdf } from "./reportPdf";

const URL_ = "https://raw.githubusercontent.com/x/y/main/data/reports/2025/a/b.pdf";

describe("proxyReportPdf", () => {
  it("원본 본문을 PDF·inline·1시간 캐시로 흘려보낸다", async () => {
    const fetchImpl = vi.fn(async () => new Response("%PDF-1.7 test", { status: 200, headers: { "content-type": "application/octet-stream", "content-length": "13" } }));
    const r = await proxyReportPdf(URL_, "사건_조사보고서.pdf", fetchImpl as unknown as typeof fetch);
    expect(fetchImpl).toHaveBeenCalledWith(URL_, expect.objectContaining({ cache: "no-store" }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.response.headers.get("content-type")).toBe("application/pdf");
    expect(r.response.headers.get("content-disposition")).toBe(`inline; filename*=UTF-8''${encodeURIComponent("사건_조사보고서.pdf")}`);
    expect(r.response.headers.get("cache-control")).toBe("private, max-age=3600");
    expect(r.response.headers.get("content-length")).toBe("13");
    expect(await r.response.text()).toBe("%PDF-1.7 test");
  });
  it("원본 404는 404", async () => {
    const r = await proxyReportPdf(URL_, "f.pdf", (async () => new Response(null, { status: 404 })) as unknown as typeof fetch);
    expect(r).toEqual({ ok: false, status: 404 });
  });
  it("원본 오류·연결 실패는 502", async () => {
    expect(await proxyReportPdf(URL_, "f.pdf", (async () => new Response("x", { status: 500 })) as unknown as typeof fetch)).toEqual({ ok: false, status: 502 });
    expect(
      await proxyReportPdf(URL_, "f.pdf", (async () => {
        throw new Error("network");
      }) as unknown as typeof fetch),
    ).toEqual({ ok: false, status: 502 });
  });
});
