import { expect, test } from "@playwright/test";

/** 응답 보안 헤더 (T8.4, 04_TRD 5절) */
for (const path of ["/", "/events", "/login", "/pdfjs/pdf.worker.min.mjs"]) {
  test(`보안 헤더: ${path}`, async ({ request }) => {
    const res = await request.get(path);
    expect(res.status()).toBe(200);
    const h = res.headers();
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-frame-options"]).toBe("SAMEORIGIN");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["permissions-policy"]).toContain("camera=()");
    expect(h["content-security-policy"]).toContain("frame-ancestors 'self'");
  });
}
