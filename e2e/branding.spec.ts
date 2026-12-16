// 아이콘·매니페스트·공유 그림 (12_브랜딩_로고_OG계획). 공유 그림은 로그인 없이 받을 수 있어야 한다(메신저·SNS 수집기)
import { expect, test } from "@playwright/test";

test("홈 head에 아이콘·매니페스트·공유 그림 태그가 있다", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveCount(1);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  const og = await page.locator('meta[property="og:image"]').first().getAttribute("content");
  expect(og).toContain("/opengraph-image");
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
});

test("기본 공유 그림·아이콘·매니페스트가 응답한다", async ({ request }) => {
  const og = await request.get("/opengraph-image");
  expect(og.status()).toBe(200);
  expect(og.headers()["content-type"]).toContain("image/png");
  const icon = await request.get("/icon.svg");
  expect(icon.status()).toBe(200);
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.status()).toBe(200);
  const body = await manifest.json();
  for (const i of body.icons) expect((await request.get(i.src)).status()).toBe(200);
});

test("사건 상세는 사건별 공유 그림·문구를 쓴다 (공개 사실만)", async ({ page, request }) => {
  await page.goto("/events/2025-09-19_월성2호기");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /월성2호기.* · 나라면$/);
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", /2025\.09\.19 · 월성2호기 · INES \d등급/);
  const src = await page.locator('meta[property="og:image"]').first().getAttribute("content");
  expect(src).toContain("/events/");
  const res = await request.get(new URL(src!).pathname + new URL(src!).search);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("image/png");
});

test("화면별 문구를 바꾼 화면도 사이트 기본 공유 그림을 유지한다", async ({ page }) => {
  await page.goto("/events");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "사건 · 나라면");
  await expect(page.locator('meta[property="og:image"]').first()).toHaveAttribute("content", /\/opengraph-image/);
  await expect(page.locator('meta[name="twitter:image"]').first()).toHaveAttribute("content", /\/twitter-image/);
});

test("탭 제목에 보이는 이름 「나라면」을 쓴다", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("나라면 — 그 순간, 나라면 어떻게 했을까");
  await page.goto("/events");
  await expect(page).toHaveTitle("사건 · 나라면");
  await page.goto("/me/settings/guide");
  await expect(page).toHaveTitle("사용법 · 나라면");
  // 비공식 표기는 상단 바가 아니라 사용법 화면에
  await expect(page.getByRole("main").getByText(/KINS 공식 앱이 아니에요/)).toBeVisible();
  await expect(page.getByRole("banner").getByText(/비공식|KINS/)).toHaveCount(0);
});

test.describe("상단 바 (05_UXUI 5.0)", () => {
  test("로고는 홈으로, 사용법 칩은 사용법 화면으로 간다", async ({ page }) => {
    await page.goto("/events");
    const bar = page.getByRole("banner");
    await expect(bar.getByText("그 순간, 나라면 어떻게 했을까")).toBeVisible();
    const help = bar.getByRole("link", { name: "사용법", exact: true });
    await expect(help).toHaveText("사용법");
    const helpBox = await help.boundingBox();
    expect(helpBox!.width).toBeGreaterThanOrEqual(48);
    expect(helpBox!.height).toBeGreaterThanOrEqual(48);
    await help.click();
    await expect(page).toHaveURL(/\/me\/settings\/guide$/);
    await expect(page.getByRole("heading", { level: 1, name: "사용법" })).toBeVisible();
    await page.getByRole("banner").getByRole("link", { name: "나라면 홈" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1, name: /안녕하세요/ })).toBeVisible();
  });

  test("시뮬레이션(집중 모드)에서는 숨긴다", async ({ page }) => {
    await page.goto("/sim/wolseong2-2025-maintenance-sample");
    await expect(page.getByRole("button", { name: "시작하기" })).toBeVisible();
    await expect(page.getByRole("link", { name: "나라면 홈" })).toHaveCount(0);
    await page.getByRole("button", { name: "시작하기" }).click();
    await expect(page.getByRole("link", { name: "나라면 홈" })).toHaveCount(0);
  });
});
