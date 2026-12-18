// 새 사용자 첫 실행 흐름 (T9.3, 09_첫사용가이드 G1, 05_UXUI 4절 1):
// 직무 선택 → (노형·발전소, 건너뛰기) → 3분 체험 시나리오 → 첫 도감 카드·배지 → 홈. 사용법 화면에서 처음 안내를 다시 본다 (T9.6)
// 화면별 첫 방문 말풍선(T9.4, G2)과 홈 "처음 5단계" 체크리스트(T9.5, G3)
import { expect, test, type Page } from "@playwright/test";

const PROGRESS_KEY = "opis-edu:progress:v1";
const EVENT = "2025-09-19_월성2호기";
const SAMPLE = "wolseong2-2025-maintenance-sample";
const tipBubble = (page: Page) => page.getByRole("dialog", { name: "처음 안내" });

/** 저장된 진도의 가이드 "해 본 동작" (기록은 하이드레이션 뒤 effect에서 남으므로 기다려 확인한다) */
const guideDone = (page: Page) =>
  page.evaluate((k) => (JSON.parse(localStorage.getItem(k) ?? "null")?.guide?.done ?? []) as string[], PROGRESS_KEY);

/** 로컬 모드 진도를 심고 새로 읽는다 */
async function seedProgress(page: Page, progress: unknown) {
  await page.goto("/login");
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [PROGRESS_KEY, JSON.stringify(progress)] as const);
}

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
  // 첫 장면: 첫 방문 말풍선 2개 (그 시점 정보만 → 고르기). 포커스가 말풍선으로 간다
  const bubble = tipBubble(page);
  await expect(bubble).toBeVisible();
  await expect(bubble).toBeFocused();
  await expect(bubble).toContainText("그 시점에 알 수 있던 정보만 보여요");
  await expect(page.locator('[data-guide-active][data-guide="sim-info"]')).toHaveCount(1);
  await bubble.getByRole("button", { name: "다음 안내" }).click();
  await expect(bubble).toContainText("하나 골라 눌러 보세요");
  await bubble.getByRole("button", { name: "알겠어요" }).click();
  await expect(bubble).toBeHidden();
  for (const [i, label] of PICKS.entries()) {
    await page.getByRole("button", { name: new RegExp(label) }).click();
    await expect(page.getByText("실제로는…")).toBeVisible();
    if (i === 0) {
      // 결과 시트 첫 방문: 해설·출처 안내. Esc로 한 번에 닫는다
      await expect(bubble).toContainText("실제로는 어땠는지");
      await page.keyboard.press("Escape");
      await expect(bubble).toBeHidden();
    } else {
      await expect(bubble).toHaveCount(0);
    }
    await page.getByRole("button", { name: /^(다음 →|결과 보기)$/ }).click();
  }
  await expect(page.getByText("새 도감 카드!").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("배지를 얻었어요").filter({ visible: true })).toBeVisible();
  await page.getByRole("link", { name: "홈", exact: true }).click();

  await expect(page.getByRole("heading", { level: 1, name: /운전원님/ })).toBeVisible();
  await expect(firstRunCard(page)).toHaveCount(0);
  // 첫 실행 뒤 홈: 처음 5단계 중 ①직무 ②체험이 저절로 체크돼 있다
  const checklist = page.getByRole("region", { name: "처음 5단계" });
  await expect(checklist).toContainText("2 / 5");
  await expect(checklist.getByRole("link", { name: "사건 상세에서 원문 보기" })).toBeVisible();
  // 홈 첫 방문 말풍선은 [건너뛰기] 한 번으로 닫힌다
  await expect(tipBubble(page)).toBeVisible();
  await tipBubble(page).getByRole("button", { name: "건너뛰기" }).click();
  await expect(tipBubble(page)).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: /운전원님/ })).toBeVisible();
  await expect(firstRunCard(page)).toHaveCount(0);
  await expect(checklist).toBeVisible();
  await expect(tipBubble(page)).toHaveCount(0);
});

test("첫 방문 말풍선: 화면마다 처음에만, 가리키는 요소가 있고 다시 들어가면 안 보인다 (T9.4)", async ({ page }) => {
  await seedProgress(page, { jobMode: "operator", guide: { firstRunDone: true } });
  for (const path of ["/", `/events/${EVENT}`, "/collection", "/me"]) {
    await page.goto(path);
    const bubble = tipBubble(page);
    await expect(bubble, path).toBeVisible();
    await expect(bubble).toBeFocused();
    // 1~3개를 차례로: 매번 가리키는 요소가 화면에 하나 있다 (09 9절 "대상 요소 존재 확인")
    for (let i = 0; i < 3; i++) {
      await expect(page.locator("[data-guide-active]"), `${path} ${i + 1}번째`).toHaveCount(1);
      const next = bubble.getByRole("button", { name: "다음 안내" });
      if (await next.isVisible()) {
        await next.click();
      } else {
        await bubble.getByRole("button", { name: "알겠어요" }).click();
        break;
      }
    }
    await expect(bubble).toBeHidden();
    await expect(page.locator("[data-guide-active]")).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("main")).toBeVisible();
    await expect(tipBubble(page), `${path} 다시 들어감`).toHaveCount(0);
  }
});

test("처음 5단계: 해 보면 저절로 체크되고, 다 하면 완료 안내 1회 (T9.5)", async ({ page }) => {
  await seedProgress(page, {
    jobMode: "operator",
    completedScenarios: [SAMPLE],
    notes: [
      { id: `${SAMPLE}:s1`, eventId: EVENT, scenarioId: SAMPLE, sceneId: "s1", kind: "mistake", body: "놓친 장면", createdAt: "2026-12-18T00:00:00Z" },
    ],
    // 말풍선은 이미 본 것으로 (이 테스트는 체크리스트만 본다)
    guide: { firstRunDone: true, seen: ["home", "event", "sim", "result", "collection", "me"] },
  });
  await page.goto("/");
  const checklist = page.getByRole("region", { name: "처음 5단계" });
  await expect(checklist).toContainText("2 / 5");

  // ③ 원문 보기
  await page.goto(`/events/${EVENT}/report/investigation`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // 제목은 서버에서 그려 하이드레이션 전에 보인다 → 기록이 남을 때까지 기다린 뒤 떠난다
  await expect.poll(() => guideDone(page)).toContain("openedReport");
  // ④ AI 조사관에게 묻기 (답변은 모의)
  await page.route("**/api/rag", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, sentences: [{ text: "예시 답변입니다.", citations: [] }], notFound: false, sources: [], keywordOnly: false, model: "test", cached: false, remaining: 5 }),
    }),
  );
  await page.goto(`/events/${EVENT}`);
  await page.getByRole("button", { name: "AI 조사관에게 묻기" }).click();
  const sheet = page.getByRole("dialog", { name: "AI 조사관" });
  await sheet.getByRole("button", { name: "직접 원인은 무엇이었나요?" }).click();
  await expect(sheet).toContainText("예시 답변입니다.");
  await page.keyboard.press("Escape");
  await page.goto("/");
  await expect(checklist).toContainText("4 / 5");

  // ⑤ 오답 노트에서 다시 풀기
  await page.goto("/me");
  await page.getByRole("link", { name: "다시 풀기" }).click();
  await expect(page).toHaveURL(new RegExp(`/sim/${SAMPLE}$`));
  await expect.poll(() => guideDone(page)).toContain("retriedNote");

  await page.goto("/");
  await expect(checklist).toHaveCount(0);
  await expect(page.getByText("준비 끝! 이제 혼자서도 할 수 있어요")).toBeVisible();
  await page.getByRole("button", { name: "확인" }).click();
  await expect(page.getByText("준비 끝!")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: /운전원님/ })).toBeVisible();
  await expect(page.getByText("준비 끝!")).toHaveCount(0);
  await expect(checklist).toHaveCount(0);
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
  // 상단 바에도 "사용법" 칩 링크가 있으므로 본문의 설정 카드를 누른다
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

test("처음 안내 다시 보기: 말풍선·처음 5단계 기록까지 되돌리고 학습 기록은 그대로 (T9.6)", async ({ page }) => {
  await seedProgress(page, {
    jobMode: "operator",
    xp: 70,
    completedScenarios: [SAMPLE],
    guide: {
      firstRunDone: true,
      seen: ["home", "event", "sim", "result", "collection", "me", "checklist"],
      done: ["openedReport", "askedAi", "retriedNote"],
    },
  });
  await page.goto("/me/settings/guide");
  await page.getByRole("button", { name: "처음 안내 다시 보기" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), PROGRESS_KEY);
  expect(saved.guide).toEqual({ firstRunDone: false, seen: [], done: [] });
  expect(saved.xp).toBe(70);
  expect(saved.completedScenarios).toEqual([SAMPLE]);
});
