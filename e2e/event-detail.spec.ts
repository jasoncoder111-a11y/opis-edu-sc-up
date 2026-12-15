// 사건 상세 탭: 요약 | 타임라인 | 원인 | 그림 | 원문 (T3.5, UX 5.6)
import { expect, test } from "@playwright/test";

test("사건 상세는 다섯 탭으로 나뉘고 키보드로도 옮겨 다닌다", async ({ page }) => {
  await page.goto("/events/2025-09-19_월성2호기");
  const tabs = page.getByRole("tablist", { name: "사건 상세" }).getByRole("tab");
  await expect(tabs).toHaveText(["요약", "타임라인", "원인", "그림", "원문"]);
  await expect(page.getByRole("tab", { name: "요약" })).toHaveAttribute("aria-selected", "true");
  // 로컬 모드: 게시된 분석이 없으니 지어낸 요약 없이 안내만
  await expect(page.getByRole("tabpanel").getByRole("heading", { name: "3분 요약" })).toBeVisible();

  await page.getByRole("tab", { name: "원문" }).click();
  await expect(page.getByRole("tabpanel")).toContainText("OPIS 번호");
  await expect(page.getByRole("tabpanel")).toContainText("출처: KINS");

  await page.getByRole("tab", { name: "원문" }).press("ArrowLeft");
  await expect(page.getByRole("tab", { name: "그림" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "그림" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel").getByRole("heading", { name: "보고서 그림" })).toBeVisible();
});
