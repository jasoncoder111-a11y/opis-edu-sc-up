// AI 프로필 화면: 로컬(체험) 모드에서는 데이터·폼 없이 안내만 보이고, 연결 테스트 라우트는 404 (T6.4)
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("로컬 모드에서 AI 프로필 화면은 서버 연결 안내만 보여준다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/admin/ai-profiles");
  await expect(page.getByRole("heading", { name: "AI 프로필" })).toBeVisible();
  await expect(page.getByText("관리자 기능은 서버(Supabase) 연결 후에 열려요")).toBeVisible();
  await expect(page.getByRole("button", { name: /연결 테스트|프로필 추가/ })).toHaveCount(0);
  await expect(page.locator('input[name="apiKey"]')).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test("로컬 모드에서 연결 테스트 라우트는 404이고 키를 돌려주지 않는다", async ({ request }) => {
  const res = await request.post("/api/ai/test", { data: { profileId: "00000000-0000-0000-0000-000000000001" } });
  expect(res.status()).toBe(404);
  expect(res.headers()["cache-control"]).toContain("no-store");
  const body = await res.json();
  expect(body.ok).toBe(false);
  expect(Object.keys(body).sort()).toEqual(["code", "message", "ok"]);
});

// AI 사용량 화면 (T6.5): 로컬 모드에서는 안내만, 지어낸 숫자·설정 표가 없다
test("로컬 모드에서 AI 사용량 화면은 서버 연결 안내만 보여준다", async ({ page }) => {
  await page.goto("/admin/ai-usage");
  await expect(page.getByRole("heading", { level: 1, name: "AI 사용량" })).toBeVisible();
  await expect(page.getByText("관리자 기능은 서버(Supabase) 연결 후에 열려요")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(page.getByText(/RAG_MODEL|OpenRouter 키/)).toHaveCount(0);
});
