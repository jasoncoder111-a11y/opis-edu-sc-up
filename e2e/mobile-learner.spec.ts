// 모바일 기본 흐름 (S1.6 / T0.6 / T8.1 일부): 비로그인(로컬 모드)으로 홈 → 시뮬레이션 완료 →
// XP·진행 반영 → 새로고침 후 유지 → 하단 탭·/me·/login. 화면마다 가로 넘침·터치 영역·기본 접근성을 함께 본다.
// 로그인은 매직링크라 CI에서 끝까지 할 수 없고, 로컬 모드에서는 안내 문구만 확인한다 (실제 Supabase 호출 없음).
import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";

// 사건 수는 생성된 사건 목록에서 센다 (주 1회 수집으로 늘어도 테스트를 고치지 않는다)
const TOTAL = (JSON.parse(readFileSync("src/generated/events.json", "utf8")) as unknown[]).length;

const SCENARIO_TITLE = /필터 덮개를 열기 전/;
const PICKS = ["덮개 볼트를 풀기 시작한다", "작업을 멈추고 보고한 뒤", "해빙까지 감시할 담당", "수위 감소를 근거로"];
const PROGRESS_KEY = "opis-edu:progress:v1";
/** 터치 영역 최소 높이(px). 디자인은 min-h-12(48px), WCAG 2.5.8·Apple HIG 기준 44px로 검사 */
const MIN_TAP = 44;

/** 가로 스크롤이 생기지 않아야 한다 (모바일 우선, UX 3절) */
async function expectNoHorizontalOverflow(page: Page) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `가로 넘침 (${page.url()})`).toBeLessThanOrEqual(innerWidth);
}

async function expectTapTarget(target: Locator) {
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  expect(box, "요소 위치를 못 찾음").not.toBeNull();
  expect(box!.height, `터치 영역 높이: ${await target.innerText()}`).toBeGreaterThanOrEqual(MIN_TAP);
  expect(box!.width).toBeGreaterThanOrEqual(MIN_TAP);
}

/**
 * 기본 접근성 스모크 (axe 미도입): 문서 언어, 확대 막지 않음, 제목 1개 이상,
 * 이름 없는 버튼·링크·입력 없음, 대체 텍스트 없는 이미지 없음.
 */
async function expectBasicA11y(page: Page) {
  const issues = await page.evaluate(() => {
    const out: string[] = [];
    if (!document.documentElement.lang) out.push("html lang 없음");
    const vp = document.querySelector('meta[name="viewport"]')?.getAttribute("content") ?? "";
    if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?(\s|,|$)/.test(vp)) out.push(`확대 막힘: ${vp}`);
    if (document.querySelectorAll("h1").length === 0) out.push("h1 없음");
    const named = (el: Element) =>
      (el.getAttribute("aria-label") ?? "").trim() ||
      (el.getAttribute("title") ?? "").trim() ||
      (el.textContent ?? "").trim() ||
      (el.getAttribute("aria-labelledby") ? "labelledby" : "");
    document.querySelectorAll("a[href], button").forEach((el) => {
      if (!named(el)) out.push(`이름 없는 ${el.tagName.toLowerCase()}: ${el.outerHTML.slice(0, 80)}`);
    });
    document.querySelectorAll("input:not([type=hidden]), select, textarea").forEach((el) => {
      const labelled = el.closest("label") || (el.id && document.querySelector(`label[for="${el.id}"]`)) || named(el);
      if (!labelled) out.push(`라벨 없는 입력: ${el.outerHTML.slice(0, 80)}`);
    });
    document.querySelectorAll("img:not([alt])").forEach((el) => out.push(`alt 없는 이미지: ${el.outerHTML.slice(0, 80)}`));
    return out;
  });
  expect(issues, `접근성 스모크 (${page.url()})`).toEqual([]);
}

async function checkScreen(page: Page) {
  await expectNoHorizontalOverflow(page);
  await expectBasicA11y(page);
}

test.describe("모바일 학습자 기본 흐름", () => {
  test("비로그인으로 시뮬레이션을 끝까지 하고, 새로고침해도 진행이 남는다", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: /안녕하세요/ })).toBeVisible();
    // 오늘의 사건은 브라우저에서 정해진다 (하이드레이션 뒤)
    const start = page.getByRole("link", { name: "시작 →" });
    await expectTapTarget(start);
    await expect(page.getByRole("link", { name: SCENARIO_TITLE })).toBeVisible(); // 이어하기 목록
    await expect(page.getByText(`0 / ${TOTAL}`)).toBeVisible();
    await checkScreen(page);

    await start.tap();
    await expect(page).toHaveURL(/\/sim\//);
    await expect(page.getByRole("navigation", { name: "주요 메뉴" })).toBeHidden(); // 집중 모드
    await expect(page.getByText("예시 · 미검수").first()).toBeVisible();
    const begin = page.getByRole("button", { name: "시작하기" });
    await expectTapTarget(begin);
    await expectTapTarget(page.getByRole("link", { name: "닫기" }));
    await checkScreen(page);
    await begin.tap();

    for (const [i, label] of PICKS.entries()) {
      await expect(page.getByLabel(`진행 ${i + 1} / ${PICKS.length}`)).toBeVisible();
      const choice = page.getByRole("button", { name: new RegExp(label) });
      await expectTapTarget(choice);
      await choice.tap();
      await expect(page.getByText("실제로는…")).toBeVisible();
      const next = page.getByRole("button", { name: /^(다음 →|결과 보기)$/ });
      await expectTapTarget(next);
      await checkScreen(page);
      await next.tap();
    }

    await expect(page.getByText("4개 장면 중 3개를 짚었어요")).toBeVisible();
    await expect(page.getByText("+110 XP")).toBeVisible();
    await expect(page.getByText("새 도감 카드!")).toBeVisible();
    // 레벨업 알림 1회 (0 → 110 XP, 견습 1 → 견습 2)
    await expect(page.getByRole("status").filter({ hasText: "레벨이 올랐어요" })).toContainText("견습 2");
    await expect(page.getByText("Lv.2 견습 2")).toBeVisible();
    // 배지 획득 토스트 1회 (s1은 놓치고 s2~s4를 짚어 세 유형이 브론즈)
    const toast = page.getByRole("status").filter({ hasText: "배지를 얻었어요" });
    await expect(toast).toContainText("절차 준수 · 브론즈");
    await expect(toast).toContainText("비상조치 · 브론즈");
    await expect(toast).toContainText("확인 수단 · 브론즈");
    await expectTapTarget(page.getByRole("button", { name: "배지 알림 닫기" }));
    await expect(page.locator('svg[data-card-art][data-state="earned"]')).toHaveCount(1); // 카드 앞면 그림
    await expectTapTarget(page.getByRole("link", { name: "노트 보기" }));
    await checkScreen(page);

    // 로컬 저장소에 기록됐는지
    const stored = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), PROGRESS_KEY);
    expect(stored?.xp).toBe(110);

    await page.getByRole("link", { name: "노트 보기" }).tap();
    await expect(page).toHaveURL(/\/me$/);
    const xpCard = page.locator("div", { has: page.getByText("XP", { exact: true }) }).last();
    await expect(xpCard).toContainText("110");
    await expect(page.getByText(/18:10/)).toBeVisible(); // 놓친 장면 노트
    // 레벨(110 XP → 견습 2)과 원인유형 배지 (s1 확인 수단은 놓침, s2~s4 짚음)
    await expect(page.getByRole("heading", { name: "레벨" })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "다음 레벨까지 진행" })).toHaveAttribute(
      "aria-valuetext",
      "견습 3까지 90 XP 남음",
    );
    await expect(page.getByRole("heading", { name: "배지" })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: /배지 진척$/ })).toHaveCount(5);
    await expect(page.getByRole("progressbar", { name: "비상조치 배지 진척" })).toHaveAttribute("aria-valuenow", "2");
    await expect(page.getByRole("progressbar", { name: "CAP 배지 진척" })).toHaveAttribute("aria-valuenow", "0");
    // 안전문화 판단 성향 레이더: 표로 읽히는 값 (데이터 없는 축은 0이 아니라 "아직 데이터 없음")
    const radar = page.getByRole("figure", { name: "안전문화 판단 성향" });
    await expect(radar).toBeVisible();
    await expect(radar.getByRole("row", { name: /^비상조치 100% 2 \/ 2$/ })).toHaveCount(1);
    await expect(radar.getByRole("row", { name: /^확인 수단 50% 1 \/ 2$/ })).toHaveCount(1);
    await expect(radar.getByRole("row", { name: /^CAP 아직 데이터 없음/ })).toHaveCount(1);
    await expect(radar).toContainText("다음엔 확인 수단 장면을 더 연습해 보면 좋아요");
    await checkScreen(page);

    // 새로고침 후에도 남아 있다 (localStorage 모드)
    await page.reload();
    await expect(xpCard).toContainText("110");
    await expect(page.getByText(/18:10/)).toBeVisible();

    await page.goto("/collection");
    await expect(page.getByRole("progressbar", { name: "확인 수단 배지 진척" })).toHaveAttribute("aria-valuenow", "1");
    // 도감 카드 그림: 얻은 카드 1장(희귀 은박), 나머지는 회색 실루엣
    await expect(page.locator("svg[data-card-art]")).toHaveCount(TOTAL);
    await expect(page.locator('svg[data-card-art][data-state="earned"][data-rare]')).toHaveCount(1);
    await expect(page.locator('svg[data-card-art][data-state="locked"]')).toHaveCount(TOTAL - 1);
    await checkScreen(page);

    await page.goto("/");
    await expect(page.getByText(`1 / ${TOTAL}`)).toBeVisible();
    await expect(page.getByLabel("레벨 견습 2")).toBeVisible(); // 🔥 옆 레벨 칩
    await expect(page.getByRole("link", { name: SCENARIO_TITLE })).toHaveCount(0); // 완료한 시나리오는 이어하기에서 빠짐
    await page.reload();
    await expect(page.getByText(`1 / ${TOTAL}`)).toBeVisible();
  });

  test("하단 탭으로 화면을 오가고, 화면이 가로로 넘치지 않는다", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "주요 메뉴" });
    await expect(nav).toBeVisible();

    const tabs = [
      { label: "사건", url: /\/events$/, heading: /사건/ },
      { label: "도감", url: /\/collection$/, heading: /도감/ },
      { label: "나", url: /\/me$/, heading: /^나$/ },
      { label: "홈", url: /\/$/, heading: /안녕하세요/ },
    ];
    for (const t of tabs) {
      const tab = nav.getByRole("link", { name: t.label });
      await expectTapTarget(tab);
      await tab.tap();
      await expect(page).toHaveURL(t.url);
      await expect(nav.getByRole("link", { name: t.label })).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("heading", { level: 1, name: t.heading })).toBeVisible();
      await checkScreen(page);
    }

    // 탭바가 마지막 내용을 가리지 않는다 (본문 아래 여백 확보)
    await page.goto("/collection");
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const lastText = page.getByText(/희귀 카드/);
    const navBox = await nav.boundingBox();
    const textBox = await lastText.boundingBox();
    expect(textBox!.y + textBox!.height).toBeLessThanOrEqual(navBox!.y);
  });

  test("사건 상세·온보딩 화면도 모바일에서 넘치지 않는다", async ({ page }) => {
    await page.goto("/events");
    await page.getByRole("link", { name: /중수누설/ }).first().tap();
    await expect(page).toHaveURL(/\/events\/.+/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await checkScreen(page);

    await page.goto("/onboarding");
    const job = page.getByRole("button", { name: /운전원/ });
    await expectTapTarget(job);
    // 하이드레이션 전 탭은 무시되므로 반영될 때까지 다시 누른다 (글꼴을 하이드레이션 뒤에 불러와 load가 빨라짐, T8.3)
    await expect(async () => {
      await job.tap();
      await expect(job).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
    }).toPass();
    await checkScreen(page);
  });

  test("/me·/login 화면이 보이고, 로컬 모드 로그인 안내가 나온다", async ({ page }) => {
    await page.goto("/me");
    await expect(page.getByRole("heading", { level: 1, name: "나" })).toBeVisible();
    await expect(page.getByText("오답·함정 노트")).toBeVisible();
    await checkScreen(page);

    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1, name: "로그인" })).toBeVisible();
    // 로컬 모드(Supabase 미연결)에서는 메일 입력란 대신 안내만 보여준다
    await expect(page.getByText("매직링크 로그인은 서버 연결 후 열려요")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "개인 메일" })).toHaveCount(0);
    const guest = page.getByRole("link", { name: "로그인 없이 체험" });
    await expectTapTarget(guest);
    await checkScreen(page);
    await guest.tap();
    await expect(page).toHaveURL(/\/$/);
  });
});
