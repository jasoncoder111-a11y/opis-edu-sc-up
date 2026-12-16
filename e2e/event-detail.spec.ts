// 사건 상세 탭: 요약 | 타임라인 | 원인 | 그림 | 원문 (T3.5, UX 5.6)
import { readFileSync } from "node:fs";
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

// ⓘ 출처 패널 (T3.9, UX 7-1): 예시 시나리오는 지어낸 출처 없이 "예시 · 미검수"만, Esc로 닫고 ⓘ로 포커스가 돌아온다
test("ⓘ 출처 패널은 바텀시트 대화상자로 열리고 Esc로 닫힌다", async ({ page }) => {
  await page.goto("/sim/wolseong2-2025-maintenance-sample");
  const trigger = page.getByRole("button", { name: "출처 정보 보기" });
  await trigger.click();
  const sheet = page.getByRole("dialog", { name: "출처 정보" });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("예시 · 미검수");
  await expect(sheet).toContainText("기록이 없어요");
  await expect(sheet).not.toContainText("생성일");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(trigger).toBeFocused();
});

// 안전문화 칩·필터 (T3.4·T6.2): 로컬 모드는 저장소(index.csv) 값. Supabase 모드는 관리자 보정이 이 값 위에 덮어써진다
test("로컬 모드의 안전문화 칩·필터는 저장소 사건 값을 따른다", async ({ page }) => {
  const events = JSON.parse(readFileSync("src/generated/events.json", "utf8")) as { id: string; safetyCultureUpgrade: boolean }[];
  const culture = events.filter((e) => e.safetyCultureUpgrade);
  await page.goto("/events");
  await page.getByRole("button", { name: "안전문화" }).click();
  await expect(page.getByText(`${culture.length}건`, { exact: true })).toBeVisible();

  const plain = events.find((e) => !e.safetyCultureUpgrade);
  await page.goto(`/events/${encodeURIComponent(culture[0].id)}`);
  await expect(page.locator("header").getByText("안전문화 결여", { exact: true })).toBeVisible();
  if (plain) {
    await page.goto(`/events/${encodeURIComponent(plain.id)}`);
    await expect(page.locator("header").getByText("안전문화 결여", { exact: true })).toHaveCount(0);
  }
});

// 이 호기 정보 (T3.19, UX 5.6): 머리말 아래 접힘 카드, 기준표의 호기 고정 정보만
test("사건 상세 '이 호기 정보' 카드는 펼치면 노형·설비용량·출처를 보인다", async ({ page }) => {
  await page.goto("/events/2025-09-19_월성2호기");
  const info = page.locator("details", { hasText: "이 호기 정보" });
  await info.getByText("이 호기 정보", { exact: true }).click();
  await expect(info.locator("dl")).toContainText("가압중수로 (CANDU)");
  await expect(info.locator("dl")).toContainText("675 MWe");
  await expect(info.locator("dl")).toContainText("계속운전 대기");
  await expect(info).toContainText("출처: KINS OPIS 국내 원전 운영 현황");
});
