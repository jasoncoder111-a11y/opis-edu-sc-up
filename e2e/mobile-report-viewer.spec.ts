// 앱 안 보고서 보기 (T3.5 원문 탭, 04_TRD `/events/[id]/report/[doc]`). Pixel 7·iPhone 14 둘 다 돈다.
// 원본 PDF는 raw.githubusercontent.com에서 읽는다. CI가 외부 네트워크에 흔들리지 않도록
// 그 요청을 가로채 저장소의 data/reports/ 파일(같은 원문)을 돌려준다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const EVENT = "2025-09-19_월성2호기";
const RAW = "https://raw.githubusercontent.com/**";

async function serveReportsFromRepo(page: Page) {
  await page.route(RAW, (route) => {
    const m = decodeURIComponent(new URL(route.request().url()).pathname).match(/\/data\/reports\/(.+\.pdf)$/);
    if (!m) return route.fulfill({ status: 404 });
    return route.fulfill({
      status: 200,
      contentType: "application/pdf",
      headers: { "access-control-allow-origin": "*" },
      body: readFileSync(join(process.cwd(), "data/reports", m[1])),
    });
  });
}

test("원문 탭의 보고서 링크는 앱 안 보기로 열리고, 1쪽을 그리고 쪽 수를 보인다", async ({ page }) => {
  await serveReportsFromRepo(page);
  await page.goto(`/events/${EVENT}`);
  await page.getByRole("tab", { name: "원문" }).click();
  const link = page.getByRole("link", { name: /사건조사보고서/ });
  await expect(link).toHaveAttribute("href", `/events/${encodeURIComponent(EVENT)}/report/investigation`);
  await link.click();

  await expect(page).toHaveURL(new RegExp(`/events/${encodeURIComponent(EVENT)}/report/investigation$`));
  await expect(page.getByRole("heading", { level: 1, name: "사건조사보고서" })).toBeVisible();
  await expect(page.getByText("출처: KINS OPIS 공개 보고서")).toBeVisible();
  await expect(page.getByRole("link", { name: "원본 PDF 내려받기" })).toHaveAttribute(
    "href",
    /^https:\/\/raw\.githubusercontent\.com\/.+_%EC%A1%B0%EC%82%AC%EB%B3%B4%EA%B3%A0%EC%84%9C\.pdf$/,
  );

  const first = page.getByRole("img", { name: "1쪽", exact: true });
  await expect(first).toBeVisible();
  // 캔버스에 실제로 그려졌다 (크기가 잡히고 흰 바탕만이 아니다)
  await expect
    .poll(() =>
      first.evaluate((c: HTMLCanvasElement) => {
        if (c.width === 0) return false;
        const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        for (let i = 0; i < d.length; i += 4 * 97) if (d[i] < 200) return true;
        return false;
      }),
    )
    .toBe(true);
  await expect(page.getByText(/^1 \/ 총 \d+쪽$/)).toBeVisible();

  await page.getByRole("link", { name: "← 사건으로 돌아가기" }).click();
  await expect(page).toHaveURL(new RegExp(`/events/${encodeURIComponent(EVENT)}$`));
});

test("쪽을 지정해 열면 그 쪽으로 바로 간다 (AI 조사관 출처 칩·ⓘ 근거 쪽)", async ({ page }) => {
  await serveReportsFromRepo(page);
  await page.goto(`/events/${EVENT}/report/investigation?page=5`);
  await expect(page.getByText(/^5 \/ 총 \d+쪽$/)).toBeVisible();
  const fifth = page.getByRole("img", { name: "5쪽", exact: true });
  await expect.poll(() => fifth.evaluate((c: HTMLCanvasElement) => c.width)).toBeGreaterThan(0);
  const box = await fifth.boundingBox();
  const vh = page.viewportSize()!.height;
  expect(box!.y).toBeLessThan(vh / 2);
  expect(box!.y + box!.height).toBeGreaterThan(0);
});

test("불러오지 못하면 다시 시도·내려받기를 안내하고, 다시 시도로 열린다", async ({ page }) => {
  let fail = true;
  await serveReportsFromRepo(page);
  // 나중에 등록한 핸들러가 먼저 불린다: 실패 중에는 끊고, 아니면 저장소 파일로 넘긴다
  await page.route(RAW, (route) => (fail ? route.abort("internetdisconnected") : route.fallback()));

  await page.goto(`/events/${EVENT}/report/grade`);
  const alert = page.getByRole("alert").filter({ hasText: "보고서를" });
  await expect(alert).toContainText("보고서를 불러오지 못했어요");
  await expect(alert.getByRole("link", { name: "원본 PDF 내려받기" })).toBeVisible();
  fail = false;
  await alert.getByRole("button", { name: "다시 시도" }).click();
  await expect(page.getByText(/^1 \/ 총 \d+쪽$/)).toBeVisible();
});

test("없는 문서 종류·사건은 404", async ({ page }) => {
  for (const path of [`/events/${EVENT}/report/nope`, "/events/2099-01-01_없음/report/grade"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: "페이지를 찾을 수 없어요" })).toBeVisible();
  }
});
