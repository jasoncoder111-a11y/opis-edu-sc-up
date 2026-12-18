// 사용자 시나리오: 직무 선택 → 오늘의 사건 → 시뮬레이션 완료 → 도감·노트 확인 (TRD 12절 E2E)
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// 사건 수는 생성된 사건 목록에서 센다 (주 1회 수집으로 늘어도 테스트를 고치지 않는다)
const TOTAL = (JSON.parse(readFileSync("src/generated/events.json", "utf8")) as unknown[]).length;

test("학습자가 시뮬레이션을 끝까지 마친다", async ({ page }) => {
  await page.goto("/onboarding");
  // 하이드레이션 전 클릭은 무시되므로 선택이 반영될 때까지 다시 누른다 (T8.3: 글꼴을 뒤로 미뤄 load가 빨라짐)
  const job = page.getByRole("button", { name: /정비원/ });
  await expect(async () => {
    await job.click();
    await expect(job).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
  }).toPass();
  await page.getByRole("button", { name: "다음" }).click();
  // 2단계 내 노형·발전소는 건너뛸 수 있다 (T3.16)
  await expect(page.getByRole("heading", { name: "어디에서 일하시나요?" })).toBeFocused();
  await page.getByRole("button", { name: "나중에 고를게요" }).click();
  // 첫 실행의 3분 체험은 건너뛸 수 있다 (T9.3, 체험 흐름은 first-run.spec)
  await page.getByRole("button", { name: "나중에 하기" }).click();
  await expect(page.getByRole("heading", { name: /정비원님/ })).toBeVisible();

  await page.goto("/sim/wolseong2-2025-maintenance-sample");
  await expect(page.getByText("예시 · 미검수").first()).toBeVisible();
  await page.getByRole("button", { name: "시작하기" }).click();

  // 장면 4개: 첫 장면만 최선이 아닌 선택, 나머지는 최선 선택
  const picks = ["덮개 볼트를 풀기 시작한다", "작업을 멈추고 보고한 뒤", "해빙까지 감시할 담당", "수위 감소를 근거로"];
  for (const [i, label] of picks.entries()) {
    await page.getByRole("button", { name: new RegExp(label) }).click();
    await expect(page.getByText("실제로는…")).toBeVisible();
    // 최선이 아닌 선택이면 더 나은 선택을 차분하게 짚어 준다 (05_UXUI 7-2)
    await expect(page.getByText("더 나은 선택")).toHaveCount(i === 0 ? 1 : 0);
    await expect(page.getByText("좋은 판단이에요")).toHaveCount(i === 0 ? 0 : 1);
    await page.getByRole("button", { name: /^(다음 →|결과 보기)$/ }).click();
  }

  await expect(page.getByText("4개 장면 중 3개를 짚었어요")).toBeVisible();
  await expect(page.getByText("+110 XP")).toBeVisible();
  await expect(page.getByText("새 도감 카드!")).toBeVisible();

  await page.getByRole("link", { name: "노트 보기" }).click();
  await expect(page.getByText(/18:10/)).toBeVisible();

  await page.goto("/collection");
  await expect(page.getByText(`1 / ${TOTAL}`)).toBeVisible();
});

test("효과음은 기본 꺼짐이고 설정에서 켜면 이 기기에 남는다", async ({ page }) => {
  await page.goto("/me/settings");
  const toggle = page.getByRole("switch", { name: "효과음" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await expect(page.getByRole("switch", { name: "효과음" })).toHaveAttribute("aria-checked", "true");
});

test("사건 라이브러리 필터가 동작한다", async ({ page }) => {
  await page.goto("/events");
  await expect(page.getByText(`${TOTAL}건`)).toBeVisible();
  await page.getByRole("button", { name: "안전문화" }).click();
  await expect(page.getByText(`${TOTAL}건`)).toBeHidden();
  await page.getByRole("searchbox", { name: "사건 검색" }).fill("월성2");
  await page.getByRole("link", { name: /중수누설/ }).click();
  await expect(page.getByRole("heading", { name: /감속재정화계통/ })).toBeVisible();
});

test("사건 라이브러리 '내 직무' 칩은 내 직무 시나리오가 있는 사건만, 없으면 빈 상태 (T3.4)", async ({ page }) => {
  // 로컬 모드 시나리오는 월성2호기 정비원 예시 하나
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("job-set")) {
      localStorage.setItem("opis-edu:progress:v1", JSON.stringify({ jobMode: "maintenance" }));
      sessionStorage.setItem("job-set", "1");
    }
  });
  await page.goto("/events");
  const myJob = page.getByRole("button", { name: "내 직무" });
  await expect(async () => {
    await myJob.click();
    await expect(myJob).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
  }).toPass();
  await expect(page.getByText("1건", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /중수누설/ })).toBeVisible();

  // 운전원이면 이 예시가 없으니 0건 → 기존 빈 상태
  await page.evaluate(() => localStorage.setItem("opis-edu:progress:v1", JSON.stringify({ jobMode: "operator" })));
  await page.reload();
  await expect(async () => {
    await myJob.click();
    await expect(myJob).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
  }).toPass();
  await expect(page.getByText("0건", { exact: true })).toBeVisible();
  await expect(page.getByText("조건에 맞는 사건이 없어요")).toBeVisible();
});

test("사건 라이브러리 노형 필터는 다른 필터와 함께 걸리고, 0건이면 빈 상태를 보여 준다", async ({ page }) => {
  // 가압중수로(CANDU) = 월성1~4호기 (신월성은 OPR1000)
  const events = JSON.parse(readFileSync("src/generated/events.json", "utf8")) as { unit: string }[];
  const candu = events.filter((e) => /^월성\d호기$/.test(e.unit)).length;
  await page.goto("/events");
  await page.getByRole("combobox", { name: "노형" }).selectOption({ label: "가압중수로 (CANDU)" });
  await expect(page.getByText(`${candu}건`, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /중수누설/ }).first()).toContainText("가압중수로 (CANDU)");
  await page.getByRole("combobox", { name: "호기" }).selectOption("한빛1호기");
  await expect(page.getByText("0건", { exact: true })).toBeVisible();
  await expect(page.getByText("조건에 맞는 사건이 없어요")).toBeVisible();
  await page.getByRole("combobox", { name: "노형" }).selectOption({ label: "노형 전체" });
  await expect(page.getByText("0건", { exact: true })).toBeHidden();
});

test("글자 크기는 3단계이고 고르면 앱 전체에 적용돼 이 기기에 남는다", async ({ page }) => {
  await page.goto("/me/settings");
  const group = page.getByRole("group", { name: "글자 크기" });
  await expect(group.getByRole("radio")).toHaveCount(3);
  await expect(group.getByRole("radio", { name: "보통" })).toBeChecked();
  const rootPx = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  const base = await rootPx();

  await group.getByText("아주 크게").click();
  await expect(group.getByRole("radio", { name: "아주 크게" })).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("data-font-size", "xlarge");
  expect(await rootPx()).toBeCloseTo(base * 1.25);

  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-font-size", "xlarge");
  await page.goto("/me/settings");
  await expect(page.getByRole("radio", { name: "아주 크게" })).toBeChecked();
});

test("온보딩에서 발전소를 고르고 설정에서 바꾸거나 지운다 (T3.16)", async ({ page }) => {
  await page.goto("/onboarding");
  const job = page.getByRole("button", { name: /운전원/ });
  await expect(async () => {
    await job.click();
    await expect(job).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
  }).toPass();
  await page.getByRole("button", { name: "다음" }).click();

  // 처음이면 2단계 버튼도 "다음"(3분 체험 안내로 이어짐, T9.3)
  const start = page.getByRole("button", { name: "다음", exact: true });
  await expect(start).toBeDisabled();
  await page.getByRole("button", { name: "발전소로" }).click();
  await page.getByLabel("본부").selectOption({ label: "한빛원자력본부" });
  await page.getByRole("radio", { name: /한빛 2발전소/ }).check();
  await start.click();
  // 처음이라 3분 체험 안내가 나온다 (T9.3) — 이 테스트는 건너뛴다
  await page.getByRole("button", { name: "나중에 하기" }).click();
  await expect(page.getByRole("heading", { name: /운전원님/ })).toBeVisible();

  await page.goto("/me/settings");
  const card = page.getByRole("heading", { name: "내 노형 · 발전소" }).locator("..");
  await expect(card).toContainText("한빛 2발전소");
  await expect(card).toContainText("OPR1000 (한국표준형)");

  // 바꾸기: 노형으로 다시 고른다
  await card.getByRole("button", { name: "바꾸기" }).click();
  await card.getByRole("button", { name: "노형으로" }).click();
  await card.getByRole("button", { name: /프라마톰형/ }).click();
  await card.getByRole("button", { name: "저장" }).click();
  await expect(card).toContainText("프라마톰형");

  await card.getByRole("button", { name: "선택 안 함" }).click();
  await expect(card).toContainText("선택 안 함");
  await page.reload();
  await expect(page.getByRole("heading", { name: "내 노형 · 발전소" }).locator("..")).toContainText("선택 안 함");
});

/** 로컬 모드 진도에 노형·발전소 선택만 넣어 둔다 (온보딩 흐름은 위 T3.16 테스트가 본다) */
async function withPlantFocus(page: import("@playwright/test").Page, plantFocus: { kind: string; key: string }) {
  await page.addInitScript((v) => {
    localStorage.setItem("opis-edu:progress:v1", JSON.stringify({ jobMode: "operator", plantFocus: v }));
  }, plantFocus);
}

test("라이브러리 '내 발전소'·'같은 노형' 칩과 발전소 드롭다운, 0건이면 [노형 전체 보기] (T3.18)", async ({ page }) => {
  const events = JSON.parse(readFileSync("src/generated/events.json", "utf8")) as { unit: string }[];
  const count = (re: RegExp) => events.filter((e) => re.test(e.unit)).length;
  const hanbit2 = count(/^한빛[34](호기$|，)/); // 한빛 2발전소 (공동 사건 "한빛3，한빛4"는 첫 호기로 해석)
  const hanbit1 = count(/^한빛[12]호기$/); // 한빛 1발전소
  await withPlantFocus(page, { kind: "plant", key: "hanbit-2" });
  await page.goto("/events");

  const myPlant = page.getByRole("button", { name: "내 발전소" });
  await expect(async () => {
    await myPlant.click();
    await expect(myPlant).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
  }).toPass();
  await expect(page.getByText(`${hanbit2}건`, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "같은 노형" })).toHaveAttribute("aria-pressed", "false");

  // 발전소 드롭다운: 상태 라벨이 함께 보인다
  await myPlant.click();
  await page.getByRole("combobox", { name: "발전소" }).selectOption({ label: "한빛 1발전소 · 계속운전 대기" });
  await expect(page.getByText(`${hanbit1}건`, { exact: true })).toBeVisible();

  // 내 발전소 + 다른 발전소 → 0건 → [노형 전체 보기]로 풀린다
  await myPlant.click();
  await expect(page.getByText("0건", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "노형 전체 보기" }).click();
  await expect(page.getByText(`${TOTAL}건`, { exact: true })).toBeVisible();
  await expect(myPlant).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("combobox", { name: "발전소" })).toHaveValue("");
});

test("홈 오늘의 사건은 내 노형 사건을 우선하고, 없으면 준비 중 안내 · 시뮬레이션 시작 안내도 선택을 따른다 (T3.18)", async ({ page }) => {
  // 저장소 예시 시나리오는 월성2호기(가압중수로) 하나 → APR1400을 고르면 내 노형 후보가 없다
  await withPlantFocus(page, { kind: "reactor", key: "apr1400" });
  await page.goto("/");
  await expect(page.getByText("내 노형 시나리오는 준비 중이에요")).toBeVisible();
  await page.goto("/sim/wolseong2-2025-maintenance-sample");
  await expect(page.getByText("내 노형과 설비·절차가 다를 수 있어요")).toBeVisible();
});

test("가압중수로를 고르면 홈 오늘의 사건이 월성 사건이고 준비 중 안내가 없다 (T3.18)", async ({ page }) => {
  await withPlantFocus(page, { kind: "reactor", key: "candu" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /운전원님/ })).toBeVisible();
  await expect(page.getByText(/· 월성\d호기$/).first()).toBeVisible();
  await expect(page.getByText("내 노형 시나리오는 준비 중이에요")).toHaveCount(0);
});
