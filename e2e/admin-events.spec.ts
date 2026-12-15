// 사건 관리 화면: 로컬(체험) 모드에서는 데이터 없이 안내만 보인다 (T6.2)
import { expect, test } from "@playwright/test";

test("로컬 모드에서 사건 관리 화면은 서버 연결 안내만 보여준다", async ({ page }) => {
  await page.goto("/admin/events?status=published&grade=1");
  await expect(page.getByRole("heading", { name: "사건 관리" })).toBeVisible();
  await expect(page.getByText("관리자 기능은 서버(Supabase) 연결 후에 열려요")).toBeVisible();
  await expect(page.getByRole("table", { name: "사건 목록" })).toHaveCount(0);
});

test("로컬 모드에서 사건 상세 주소도 안내만 보여준다", async ({ page }) => {
  await page.goto("/admin/events?id=10000000-0000-0000-0000-000000000001");
  await expect(page.getByText("관리자 기능은 서버(Supabase) 연결 후에 열려요")).toBeVisible();
  await expect(page.getByRole("button", { name: "게시" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "태그 저장" })).toHaveCount(0);
});
