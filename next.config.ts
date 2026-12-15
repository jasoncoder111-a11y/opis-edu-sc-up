import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // 검수 화면 원문 PDF 라우트(T6.3)가 저장소 PDF를 읽는다 → 배포 함수에 PDF만 함께 싣는다
  outputFileTracingIncludes: {
    "/api/reports/**": ["./data/reports/**/*.pdf"],
  },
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
