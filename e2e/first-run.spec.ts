// 새 사용자 첫 실행 흐름 (T9.3, 09_첫사용가이드 G1, 05_UXUI 4절 1):
// 직무 선택 → (노형·발전소, 건너뛰기) → 3분 체험 시나리오 → 첫 도감 카드·배지 → 홈. 사용법 화면에서 처음 안내를 다시 본다 (T9.6)
import { expect, test } from "@playwright/test";

const PICKS = ["덮개 볼트를 풀기 시작한다", "작업을 멈추고 보고한 뒤", "해빙까지 감시할 담당", "수위 감소를 근거로"];
const firstRunCard = (page: import("@playwright/test").Page) => page.getByText(/처음이세요\?|3분 체험으로 쓰는 법을/).filter({ visible: true });

test("새 사용자가 직무를 고르고 3분 체험을 끝낸 뒤 홈으로 간다", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /안녕하세요/ })).toBeVisible();
  await expect(firstRunCard(page)).toBeVisible();
  await page.getByRole("link", { name: "시작하기" }).click();

  await expect(page).toHaveURL(/\/onboarding$/);
  const job = page.getByRole("button", { name: /운전원/ });
  await expect(async () => {
    await job.click();
    await expect(job).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
  }).toPass();
  await page.getByRole("button", { name: "다음" }).click();
  // 내 노형·발전소는 건너뛸 수 있다 (T3.16)
  await page.getByRole("button", { name: "나중에 고를게요" }).click();

  // 체험 시나리오: 운전원 시나리오가 없으면 게시·예시 중 장면이 가장 적은 것
  await expect(page).toHaveURL(/\/onboarding\/trial$/);
  await expect(page.getByRole("heading", { level: 1, name: "3분 체험을 해 볼까요?" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "필터 덮개를 열기 전, 무엇을 확인할까" })).toBeVisible();
  await expect(page.getByText(/예시 · 미검수/).filter({ visible: true })).toBeVisible();
  const start = page.getByRole("button", { name: "체험 시작" });
  expect((await start.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await start.click();

  await expect(page).toHaveURL(/\/sim\/wolseong2-2025-maintenance-sample$/);
  await page.getByRole("button", { name: "시작하기" }).click();
  for (const label of PICKS) {
    await page.getByRole("button", { name: new RegExp(label) }).click();
    await expect(page.getByText("실제로는…")).toBeVisible();
    await page.getByRole("button", { name: /^(다음 →|결과 보기)$/ }).click();
  }
  await expect(page.getByText("새 도감 카드!").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("배지를 얻었어요").filter({ visible: true })).toBeVisible();
  await page.getByRole("link", { name: "홈", exact: true }).click();

  await expect(page.getByRole("heading", { level: 1, name: /운전원님/ })).toBeVisible();
  await expect(firstRunCard(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: /운전원님/ })).toBeVisible();
  await expect(firstRunCard(page)).toHaveCount(0);
});

test("체험은 나중에 할 수 있고, 사용법 화면에서 처음 안내를 다시 본다", async ({ page }) => {
  await page.goto("/onboarding");
  const job = page.getByRole("button", { name: /기타/ });
  await expect(async () => {
    await job.click();
    await expect(job).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
  }).toPass();
  await page.getByRole("button", { name: "다음" }).click();
  // 내 노형·발전소는 건너뛸 수 있다 (T3.16)
  await page.getByRole("button", { name: "나중에 고를게요" }).click();
  await page.getByRole("button", { name: "나중에 하기" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /기타님/ })).toBeVisible();
  await expect(firstRunCard(page)).toHaveCount(0);

  await page.goto("/me/settings");
  // 상단 바에도 "사용법"(?) 링크가 있으므로 본문의 설정 카드를 누른다
  await page.getByRole("main").getByRole("link", { name: /사용법/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "사용법" })).toBeVisible();
  // 자주 묻는 것: 펼치면 답이 보인다
  await page.getByText("로그인 메일이 안 와요").click();
  await expect(page.getByText(/스팸함/).filter({ visible: true })).toBeVisible();

  await page.getByRole("button", { name: "처음 안내 다시 보기" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole("button", { name: /기타/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "다음" }).click();
  // 내 노형·발전소는 건너뛸 수 있다 (T3.16)
  await page.getByRole("button", { name: "나중에 고를게요" }).click();
  await expect(page).toHaveURL(/\/onboarding\/trial$/);
});
