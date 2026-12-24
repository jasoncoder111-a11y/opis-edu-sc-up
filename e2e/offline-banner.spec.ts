// 오프라인 배너·서비스 워커 파일 (T3.12, 05_UXUI 7절). 워커 동작은 playwright.config에서 막고 단위 시험(sw.test.ts)으로 본다
import { expect, test } from "@playwright/test";

const TEXT = "오프라인 · 저장된 사건만 볼 수 있어요";

test("연결이 끊기면 상단 배너가 뜨고 다시 연결되면 사라진다", async ({ page, context }) => {
  await page.goto("/events");
  await expect(page.getByText(TEXT)).toHaveCount(0);
  await context.setOffline(true);
  await expect(page.getByRole("status").getByText(TEXT)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText(TEXT)).toHaveCount(0);
});

test("서비스 워커 파일은 늘 새로 받는 헤더로 나간다", async ({ request }) => {
  const res = await request.get("/sw.js");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("javascript");
  expect(res.headers()["cache-control"]).toContain("no-store");
  expect(await res.text()).toContain("naramyeon-");
});
