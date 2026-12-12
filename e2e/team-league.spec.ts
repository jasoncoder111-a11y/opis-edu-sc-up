// 팀 목표·팀 리그 (T5.6): 로컬 모드(서버 연결 없음)에서는 팀 기능을 지어내지 않고 "로그인하면 팀 목표가 보여요"만 보인다.
// 홈 카드 → /team(계산 방법 안내) → 설정의 팀 목표 칸. 실제 팀 합계·이름 공개는 DB 테스트(supabase/tests/30_team_league.test.sql)가 본다.
import { expect, test, type Page } from "@playwright/test";

async function expectNoHorizontalOverflow(page: Page) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `가로 넘침 (${page.url()})`).toBeLessThanOrEqual(innerWidth);
}

test.describe("팀 목표 (로컬 모드)", () => {
  test("홈·팀·설정 모두 로그인 안내만 보이고 지어낸 팀원이 없다", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const card = page.getByRole("region", { name: "이번 주 팀 목표" });
    await expect(card).toContainText("로그인하면 팀 목표가 보여요");
    await expect(card).toContainText("체험(로컬) 모드");
    await expect(card.getByRole("progressbar")).toHaveCount(0);
    await expectNoHorizontalOverflow(page);

    await page.goto("/team");
    await expect(page.getByRole("heading", { level: 1, name: "팀 목표" })).toBeVisible();
    await expect(page.getByText("로그인하면 팀 목표가 보여요")).toBeVisible();
    await expect(page.getByRole("heading", { name: "이렇게 셈해요" })).toBeVisible();
    await expect(page.getByText("개인 이름은 본인이 설정에서 켤 때만 보여요")).toBeVisible();
    // 순위·팀원 목록은 없다
    await expect(page.getByRole("heading", { name: "이름을 공개한 팀원" })).toHaveCount(0);
    await expect(page.getByRole("list").filter({ hasText: "XP" })).toHaveCount(0);
    await expectNoHorizontalOverflow(page);

    await page.goto("/me/settings");
    const settings = page.getByRole("region", { name: "팀 목표" });
    await expect(settings).toContainText("로그인하면 팀 목표가 보여요");
    await expect(settings.getByRole("switch")).toHaveCount(0); // 로그인 전에는 켤 수 없다
    await expectNoHorizontalOverflow(page);

    // 도감 탭 하단 링크 (05_UXUI)
    await page.goto("/collection");
    await page.getByRole("link", { name: "팀 보기" }).click();
    await expect(page).toHaveURL(/\/team$/);
  });
});
