// 시나리오 검수 화면: 로컬(체험) 모드에서는 데이터 없이 안내만 보인다 (T6.3)
import { expect, test } from "@playwright/test";

test("로컬 모드에서 시나리오 검수 화면은 서버 연결 안내만 보여준다", async ({ page }) => {
  await page.goto("/admin/scenarios?status=draft");
  await expect(page.getByRole("heading", { name: "시나리오 검수" })).toBeVisible();
  await expect(page.getByText("검수 기능은 서버(Supabase) 연결 후에 열려요")).toBeVisible();
  await expect(page.getByRole("list", { name: "시나리오 목록" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "게시" })).toHaveCount(0);
});

test("로컬 모드에서 시나리오 상세 주소도 안내만 보여준다", async ({ page }) => {
  await page.goto("/admin/scenarios?id=20000000-0000-0000-0000-000000000003");
  await expect(page.getByText("검수 기능은 서버(Supabase) 연결 후에 열려요")).toBeVisible();
  await expect(page.getByRole("button", { name: "반려" })).toHaveCount(0);
});

test("사건 상세의 예시 시나리오에는 미검수 표시가 붙는다", async ({ page }) => {
  await page.goto("/events/2025-09-19_월성2호기");
  await expect(page.getByRole("link", { name: "시작 →" })).toBeVisible();
  await expect(page.getByText("예시 · 미검수").first()).toBeVisible();
  await expect(page.getByText("사람 검수를 거쳐")).toHaveCount(0);
});

// T9.7: 검수 첫 사용 안내는 검수자·관리자에게만 보인다. 로컬 체험 모드는 역할이 없어 보이지 않는다
// (역할이 필요한 안내·체크리스트 화면은 서버 연결 환경이 있어야 열려 단위 테스트(domain/reviewGuide)로 고정한다)
test("로컬 모드에서는 검수 첫 사용 안내와 체크리스트가 보이지 않는다", async ({ page }) => {
  await page.goto("/admin/scenarios");
  await expect(page.getByRole("heading", { name: "시나리오 검수" })).toBeVisible();
  await expect(page.getByTestId("admin-first-guide")).toHaveCount(0);
  await expect(page.getByTestId("review-checklist")).toHaveCount(0);
});
