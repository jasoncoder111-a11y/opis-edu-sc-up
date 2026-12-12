// 초대 관리 화면: 로컬(체험) 모드에서는 데이터 없이 안내만 보인다 (T6.6)
import { expect, test } from "@playwright/test";

test("로컬 모드에서 초대 관리 화면은 서버 연결 안내만 보여준다", async ({ page }) => {
  await page.goto("/admin/invites");
  await expect(page.getByRole("heading", { name: "초대 관리" })).toBeVisible();
  await expect(page.getByText("관리자 기능은 서버(Supabase) 연결 후에 열려요")).toBeVisible();
  await expect(page.getByRole("button", { name: "초대 추가" })).toHaveCount(0);
});
