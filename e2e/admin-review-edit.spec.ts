// 검수 화면 원문 PDF·고치기 (T6.3): 로컬(체험) 모드에서는 원문 PDF 라우트만 열리고, 고치기는 보이지 않는다
import { expect, test } from "@playwright/test";

const FOLDER = encodeURIComponent("2025-09-19_월성2호기");

test("원문 PDF 라우트는 저장소 PDF를 같은 출처로 내준다", async ({ request }) => {
  const res = await request.get(`/api/reports/${FOLDER}/investigation`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("application/pdf");
  expect(res.headers()["content-disposition"]).toContain("inline");
  expect((await res.body()).subarray(0, 5).toString()).toBe("%PDF-");
  expect((await request.get(`/api/reports/${FOLDER}/grade`)).status()).toBe(200);
});

test("정해진 사건·문서가 아니면 404", async ({ request }) => {
  expect((await request.get(`/api/reports/${FOLDER}/press`)).status()).toBe(404);
  expect((await request.get(`/api/reports/2099-01-01_없는호기/investigation`)).status()).toBe(404);
  expect((await request.get(`/api/reports/..%2F..%2Fpackage.json/investigation`)).status()).toBe(404);
});

test("로컬 모드의 구조화 검수 상세는 안내만, 고치기 버튼 없음", async ({ page }) => {
  await page.goto("/admin/structure?event=10000000-0000-0000-0000-000000000001");
  await expect(page.getByText("검수 기능은 서버(Supabase) 연결 후에 쓸 수 있어요.")).toBeVisible();
  await expect(page.getByRole("button", { name: /고치기/ })).toHaveCount(0);
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("로컬 모드의 시나리오 검수 상세도 고치기 버튼 없음", async ({ page }) => {
  await page.goto("/admin/scenarios?id=20000000-0000-0000-0000-000000000003");
  await expect(page.getByText("검수 기능은 서버(Supabase) 연결 후에 열려요")).toBeVisible();
  await expect(page.getByRole("button", { name: /고치기/ })).toHaveCount(0);
});
