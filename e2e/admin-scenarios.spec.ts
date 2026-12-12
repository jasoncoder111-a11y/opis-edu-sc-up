// 시나리오 검수 화면: 로컬(체험) 모드에서는 데이터 없이 안내만 보인다 (T6.3)
import { expect, test } from "@playwright/test";

test("로컬 모드에서 시나리오 검수 화면은 서버 연결 안내만 보여준다", async ({ page }) => {
  await page.goto("/admin/scenarios?status=draft");
  await expect(page.getByRole("heading", { name: "시나리오 검수" })).toBeVisible();
  await expect(page.getByText("검수 기능은 서버(Supabase) 연결 후에 열려요")).toBeVisible();
  await expect(page.getByRole("list", { name: "시나리오 목록" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "게시" })).toHaveCount(0);
});

test("로컬 모드에서 시나리오 상세 주소도 안내만 보여준다", async ({ page }) => {
  await page.goto("/admin/scenarios?id=20000000-0000-0000-0000-000000000003");
  await expect(page.getByText("검수 기능은 서버(Supabase) 연결 후에 열려요")).toBeVisible();
  await expect(page.getByRole("button", { name: "반려" })).toHaveCount(0);
});

test("사건 상세의 예시 시나리오에는 미검수 표시가 붙는다", async ({ page }) => {
  await page.goto("/events/2025-09-19_월성2호기");
  await expect(page.getByRole("link", { name: "시작 →" })).toBeVisible();
  await expect(page.getByText("예시 · 미검수").first()).toBeVisible();
  await expect(page.getByText("사람 검수를 거쳐")).toHaveCount(0);
});
