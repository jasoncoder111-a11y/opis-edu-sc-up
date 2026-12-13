// 하루 3분 도전 (T5.10): 비로그인(로컬 모드)으로 홈 카드 → /daily 3장 완료 → XP·연속일 반영 →
// 중간에 새로고침해도 이어서, 끝낸 뒤 새로고침해도 완료 상태가 남는다.
// 예시 시나리오 1건만 있어 카드는 장면 판단·원인 사슬로 구성된다 (교훈 카드는 다른 사건 시나리오가 있어야 나온다).
import { expect, test, type Page } from "@playwright/test";

const PROGRESS_KEY = "opis-edu:progress:v1";

async function stored(page: Page) {
  return page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), PROGRESS_KEY);
}

async function expectNoHorizontalOverflow(page: Page) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `가로 넘침 (${page.url()})`).toBeLessThanOrEqual(innerWidth);
}

/** 지금 보이는 카드 하나에 답한다 (원인 사슬은 보이는 순서대로 쌓고 확인) */
async function answerCurrentCard(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const confirm = page.getByRole("button", { name: "순서 확인" });
  if ((await confirm.count()) > 0) {
    await expect(confirm).toBeDisabled();
    const items = page.locator('button[aria-pressed="false"]');
    const n = await items.count();
    expect(n).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < n; i++) await items.first().click();
    await confirm.click();
    await expect(page.getByRole("heading", { name: "일이 벌어진 순서는 이랬어요" })).toBeVisible();
  } else {
    await page.getByRole("button", { name: /^A\. / }).click();
    await expect(page.getByText("실제로는…")).toBeVisible();
  }
}

test.describe("하루 3분 도전", () => {
  test("홈 카드에서 시작해 3장을 마치면 XP가 오르고, 새로고침해도 완료 상태가 남는다", async ({ page }) => {
    await page.goto("/");
    const card = page.getByRole("region", { name: "오늘의 3분 도전" });
    await expect(card.getByRole("link", { name: "도전하기 →" })).toBeVisible();
    await expect(card).toContainText("카드 3장");
    await expect(card).toContainText(/이번 주 테마 .+ · 이번 주 0장면/);
    await expectNoHorizontalOverflow(page);
    expect((await stored(page))?.xp ?? 0).toBe(0);

    await card.getByRole("link", { name: "도전하기 →" }).click();
    await expect(page).toHaveURL(/\/daily$/);
    await expect(page.getByRole("navigation", { name: "주요 메뉴" })).toBeHidden(); // 집중 모드
    await expect(page.getByText("예시 · 미검수").first()).toBeVisible();

    // 1장: 답한 뒤 새로고침하면 2장째부터 이어진다
    await expect(page.getByLabel("진행 1 / 3")).toBeVisible();
    await answerCurrentCard(page);
    await expectNoHorizontalOverflow(page);
    expect((await stored(page)).xp).toBe(10);
    await page.reload();
    await expect(page.getByLabel("진행 2 / 3")).toBeVisible();

    await answerCurrentCard(page);
    await page.getByRole("button", { name: "다음 →" }).click();
    await expect(page.getByLabel("진행 3 / 3")).toBeVisible();
    await answerCurrentCard(page);
    await expectNoHorizontalOverflow(page);
    await page.getByRole("button", { name: "결과 보기" }).click();

    await expect(page.getByRole("heading", { name: "오늘의 3분 도전 완료" })).toBeVisible();
    await expect(page.getByText("+50 XP")).toBeVisible();
    await expect(page.getByText("🔥 연속 1일")).toBeVisible();
    const after = await stored(page);
    expect(after.xp).toBe(50);
    expect(after.streak.current).toBe(1);
    expect(after.challenge.day.cardIds).toHaveLength(3);

    await page.getByRole("link", { name: "홈으로" }).click();
    await expect(page).toHaveURL(/\/$/);
    const done = page.getByRole("region", { name: "오늘의 3분 도전" });
    await expect(done).toContainText("오늘 도전을 마쳤어요");
    await expect(done).toContainText("내일 새 카드가 준비돼요");
    await expect(page.getByText("🔥 1일")).toBeVisible();

    await page.reload();
    await expect(page.getByRole("region", { name: "오늘의 3분 도전" })).toContainText("오늘 도전을 마쳤어요");
    await page.goto("/daily");
    await expect(page.getByRole("heading", { name: "오늘의 3분 도전 완료" })).toBeVisible();
    expect((await stored(page)).xp).toBe(50); // 다시 열어도 XP는 그대로
  });
});
