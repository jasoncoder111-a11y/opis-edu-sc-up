import type { NextConfig } from "next";

/**
 * 모든 응답에 붙이는 보안 헤더 (04_TRD 5절). HSTS는 Vercel이 붙인다.
 * - SAMEORIGIN·'self': 검수 화면이 같은 출처의 원문 PDF를 iframe으로 보여 주므로 전면 차단(DENY)은 쓰지 않는다.
 * - CSP에 script-src는 넣지 않았다: 글자 크기 초기화와 Next의 인라인 스크립트가 있어 nonce가 필요하고, 그러면 정적 화면을 못 쓴다.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'" },
];

const nextConfig: NextConfig = {
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
