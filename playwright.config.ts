import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  use: { baseURL: `http://localhost:${PORT}`, locale: "ko-KR", timezoneId: "Asia/Seoul" },
  projects: [
    // Android 크롬 에뮬레이션: 모든 E2E
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    // iPhone 사파리(WebKit): 모바일 기본 흐름만 (CI 시간 절약, S1.6)
    { name: "mobile-safari", use: { ...devices["iPhone 14"] }, testMatch: /mobile-.*\.spec\.ts/ },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
