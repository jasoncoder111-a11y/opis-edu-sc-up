// 그림 검수 화면: 로컬(체험) 모드에서는 데이터 없이 안내만 보인다 (T6.3 일부)
import { expect, test } from "@playwright/test";

test("로컬 모드에서 그림 검수 화면은 서버 연결 안내만 보여준다", async ({ page }) => {
  await page.goto("/admin/figures?status=draft&page=2");
  await expect(page.getByRole("heading", { name: "그림 검수" })).toBeVisible();
  await expect(page.getByText("관리자 기능은 서버(Supabase) 연결 후에 열려요")).toBeVisible();
  await expect(page.getByRole("button", { name: "이 사건 그림 모두 게시" })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "그림 목록" })).toHaveCount(0);
});
