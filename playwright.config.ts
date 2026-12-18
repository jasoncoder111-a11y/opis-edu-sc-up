import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
/** 로컬 Supabase 스택에 붙은 빌드로 매직링크 로그인까지 시험할 때만 1 (CI 잡 e2e-supabase, T8.1) */
const SUPABASE_E2E = process.env.E2E_SUPABASE === "1";
const SUPABASE_SPEC = /supabase-.*\.spec\.ts/;

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  use: { baseURL: `http://localhost:${PORT}`, locale: "ko-KR", timezoneId: "Asia/Seoul" },
  projects: SUPABASE_E2E
    ? // 로컬 Supabase 모드 빌드: 로그인 흐름만 (나머지 E2E는 로컬 모드 화면을 기준으로 한다)
      [{ name: "supabase", use: { ...devices["Pixel 7"] }, testMatch: SUPABASE_SPEC }]
    : [
        // Android 크롬 에뮬레이션: 모든 E2E
        { name: "mobile", use: { ...devices["Pixel 7"] }, testIgnore: SUPABASE_SPEC },
        // iPhone 사파리(WebKit): 모바일 기본 흐름만 (CI 시간 절약, S1.6)
        { name: "mobile-safari", use: { ...devices["iPhone 14"] }, testMatch: /mobile-.*\.spec\.ts/ },
      ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
