// 사용자 시나리오: 직무 선택 → 오늘의 사건 → 시뮬레이션 완료 → 도감·노트 확인 (TRD 12절 E2E)
import { expect, test } from "@playwright/test";

test("학습자가 시뮬레이션을 끝까지 마친다", async ({ page }) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: /정비원/ }).click();
  await page.getByRole("button", { name: "시작하기" }).click();
  await expect(page.getByRole("heading", { name: /정비원님/ })).toBeVisible();

  await page.goto("/sim/wolseong2-2025-maintenance-sample");
  await expect(page.getByText("예시 · 미검수").first()).toBeVisible();
  await page.getByRole("button", { name: "시작하기" }).click();

  // 장면 4개: 첫 장면만 최선이 아닌 선택, 나머지는 최선 선택
  const picks = ["덮개 볼트를 풀기 시작한다", "작업을 멈추고 보고한 뒤", "해빙까지 감시할 담당", "수위 감소를 근거로"];
  for (const label of picks) {
    await page.getByRole("button", { name: new RegExp(label) }).click();
    await expect(page.getByText("실제로는…")).toBeVisible();
    await page.getByRole("button", { name: /^(다음 →|결과 보기)$/ }).click();
  }

  await expect(page.getByText("4개 장면 중 3개를 짚었어요")).toBeVisible();
  await expect(page.getByText("+110 XP")).toBeVisible();
  await expect(page.getByText("새 도감 카드!")).toBeVisible();

  await page.getByRole("link", { name: "노트 보기" }).click();
  await expect(page.getByText(/18:10/)).toBeVisible();

  await page.goto("/collection");
  await expect(page.getByText("1 / 35")).toBeVisible();
});

test("사건 라이브러리 필터가 동작한다", async ({ page }) => {
  await page.goto("/events");
  await expect(page.getByText("35건")).toBeVisible();
  await page.getByRole("button", { name: "안전문화" }).click();
  await expect(page.getByText("35건")).toBeHidden();
  await page.getByRole("searchbox", { name: "사건 검색" }).fill("월성2");
  await page.getByRole("link", { name: /중수누설/ }).click();
  await expect(page.getByRole("heading", { name: /감속재정화계통/ })).toBeVisible();
});
