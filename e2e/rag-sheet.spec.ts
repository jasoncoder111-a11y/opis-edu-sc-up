// AI 조사관 바텀시트 (T4.5, 03_PRD F-RAG-01~04, 05_UXUI 5.8)
import { expect, test } from "@playwright/test";

const EVENT = "2025-09-19_월성2호기";
const OTHER = "2025-01-12_월성2호기";

test("로컬 모드: 묻기를 하면 로그인 안내가 나오고 Esc로 닫으면 여는 버튼으로 돌아온다", async ({ page }) => {
  await page.goto(`/events/${EVENT}`);
  const trigger = page.getByRole("button", { name: "AI 조사관에게 묻기" });
  await trigger.click();
  const sheet = page.getByRole("dialog", { name: "AI 조사관" });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("보고서 기반 답변이며 한계가 있어요. 공식 절차서를 우선하세요");
  await expect(sheet).toContainText("개인정보는 입력하지 마세요");
  await expect(sheet).toContainText("외부 AI 서비스");
  await expect(sheet.getByRole("list", { name: "추천 질문" }).getByRole("button")).toHaveCount(3);

  // 로컬 모드에는 로그인이 없어 /api/rag가 401 → 로그인 안내
  await sheet.getByRole("button", { name: "직접 원인은 무엇이었나요?" }).click();
  await expect(sheet).toContainText("로그인하면 AI 조사관에게 물어볼 수 있어요");
  await expect(sheet.getByRole("link", { name: "로그인" })).toHaveAttribute(
    "href",
    `/login?next=${encodeURIComponent(`/events/${encodeURIComponent(EVENT)}`)}`,
  );

  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("답변: 문장마다 출처 칩, 다른 사건 칩은 사건 이름과 그 사건의 원문 쪽", async ({ page }) => {
  let sent: unknown = null;
  await page.route("**/api/rag", async (route) => {
    sent = route.request().postDataJSON();
    const cite = (folder: string, label: string, page: number) => ({
      n: 1,
      eventId: `db-${folder}`,
      eventFolder: folder,
      eventLabel: label,
      documentKind: "investigation",
      page,
    });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        sentences: [
          { text: "예시 문장 하나입니다.", citations: [cite(EVENT, "2025.09.19 · 월성2호기", 7)] },
          { text: "예시 문장 둘입니다.", citations: [cite(OTHER, "2025.01.12 · 월성2호기", 3)] },
        ],
        notFound: false,
        sources: [],
        keywordOnly: false,
        model: "test",
        cached: false,
        remaining: 17,
      }),
    });
  });

  await page.goto(`/events/${EVENT}`);
  await page.getByRole("button", { name: "AI 조사관에게 묻기" }).click();
  const sheet = page.getByRole("dialog", { name: "AI 조사관" });
  await sheet.getByRole("textbox", { name: "질문" }).fill("무슨 일이 있었나요?");
  await sheet.getByRole("button", { name: "묻기" }).click();

  await expect(sheet).toContainText("예시 문장 하나입니다.");
  expect(sent).toEqual({ question: "무슨 일이 있었나요?", eventId: EVENT });
  await expect(sheet).toContainText("오늘 17회 남음");
  await expect(sheet).toContainText("AI 답변 · 미검수");

  const own = sheet.getByRole("link", { name: "출처 원문 보기: 조사보고서 7쪽" });
  await expect(own).toHaveAttribute("href", `/events/${encodeURIComponent(EVENT)}/report/investigation?page=7`);
  const other = sheet.getByRole("link", { name: "출처 원문 보기: 2025.01.12 · 월성2호기 · 조사보고서 3쪽" });
  await expect(other).toHaveAttribute("href", `/events/${encodeURIComponent(OTHER)}/report/investigation?page=3`);
});

test("한도를 다 쓰면 안내하고 더 묻지 않는다", async ({ page }) => {
  await page.route("**/api/rag", (route) =>
    route.fulfill({
      status: 429,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, error: "daily_limit", message: "오늘 AI 조사관 질문 20회를 모두 쓰셨어요.", remaining: 0 }),
    }),
  );
  await page.goto(`/events/${EVENT}`);
  await page.getByRole("button", { name: "AI 조사관에게 묻기" }).click();
  const sheet = page.getByRole("dialog", { name: "AI 조사관" });
  await sheet.getByRole("button", { name: "이 사건은 어떻게 발견됐나요?" }).click();
  await expect(sheet).toContainText("모두 쓰셨어요");
  await expect(sheet).toContainText("오늘 0회 남음");
  await expect(sheet.getByRole("button", { name: "묻기" })).toBeDisabled();
});

test("시뮬레이션 장면 중에는 AI 조사관을 두지 않고 완료 화면에서 보인다 (사후편향 방지)", async ({ page }) => {
  await page.goto("/sim/wolseong2-2025-maintenance-sample");
  const ask = page.getByRole("button", { name: "AI 조사관에게 묻기" });
  await page.getByRole("button", { name: "시작하기" }).click();
  const picks = ["덮개 볼트를 풀기 시작한다", "작업을 멈추고 보고한 뒤", "해빙까지 감시할 담당", "수위 감소를 근거로"];
  for (const label of picks) {
    await expect(page.getByText("지금 알 수 있는 정보")).toBeVisible();
    await expect(ask).toHaveCount(0);
    await page.getByRole("button", { name: new RegExp(label) }).click();
    await expect(ask).toHaveCount(0);
    await page.getByRole("button", { name: /^(다음 →|결과 보기)$/ }).click();
  }
  await expect(page.getByText(/개 장면 중 \d+개를 짚었어요/)).toBeVisible();
  await ask.click();
  await expect(page.getByRole("dialog", { name: "AI 조사관" })).toBeVisible();
});
