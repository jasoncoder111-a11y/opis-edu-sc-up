// 접근성 점검 (T8.2, 05_UXUI 2절·7절): axe(WCAG 2 A/AA)로 로컬 모드 학습자·관리자 화면과 바텀시트를 검사하고,
// 모션 줄이기·글자 크기 최대(360px 화면)·배지 토스트 라이브 영역을 확인한다.
// 실제 기기 스크린리더(TalkBack·VoiceOver) 낭독은 자동화로 대신할 수 없어 수동 점검으로 남긴다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const EVENT = "2025-09-19_월성2호기";
/** 도감 카드 수 = 사건 수 (수집으로 늘어나므로 events.json에서 센다) */
const TOTAL = (JSON.parse(readFileSync("src/generated/events.json", "utf8")) as unknown[]).length;
const SAMPLE_SIM = "/sim/wolseong2-2025-maintenance-sample";
const PICKS = ["덮개 볼트를 풀기 시작한다", "작업을 멈추고 보고한 뒤", "해빙까지 감시할 담당", "수위 감소를 근거로"];
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** 대비 4.5:1(7절)은 라이트·다크 모두 지켜야 한다 */
const SCHEMES = ["light", "dark"] as const;

async function expectNoAxeViolations(page: Page, label: string, include?: string) {
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  if (include) builder = builder.include(include);
  const { violations } = await builder.analyze();
  const summary = violations.map(
    (v) => `${v.id} (${v.impact}): ${v.help}\n` + v.nodes.map((n) => `  - ${n.target.join(" ")} :: ${n.failureSummary?.replace(/\n/g, " ")}`).join("\n"),
  );
  expect.soft(summary, `axe 위반 · ${label}`).toEqual([]);
}

async function playSampleToEnd(page: Page) {
  await page.goto(SAMPLE_SIM);
  await page.getByRole("button", { name: "시작하기" }).click();
  for (const label of PICKS) {
    await page.getByRole("button", { name: new RegExp(label) }).click();
    await expect(page.getByText("실제로는…")).toBeVisible();
    await page.getByRole("button", { name: /^(다음 →|결과 보기)$/ }).click();
  }
  await expect(page.getByText("4개 장면 중 3개를 짚었어요")).toBeVisible();
}

for (const scheme of SCHEMES) {
  test.describe(`axe 검사 · ${scheme}`, () => {
    // 등장 애니메이션(투명도) 중간에 대비를 재면 오탐이 나서 모션을 끄고 잰다. 모션 자체는 아래 별도 테스트에서 본다.
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    });

    test("정적 화면: 홈·온보딩·라이브러리·나·설정·오늘의 도전·팀·로그인·404", async ({ page }) => {
      const screens: { path: string; ready: () => Promise<void> }[] = [
        { path: "/", ready: () => expect(page.getByRole("heading", { level: 1, name: /안녕하세요/ })).toBeVisible() },
        { path: "/onboarding", ready: () => expect(page.getByRole("button", { name: /운전원/ })).toBeVisible() },
        { path: "/onboarding/trial", ready: () => expect(page.getByRole("button", { name: "체험 시작" })).toBeVisible() },
        { path: "/me/settings/guide", ready: () => expect(page.getByRole("button", { name: "처음 안내 다시 보기" })).toBeVisible() },
        { path: "/events", ready: () => expect(page.getByRole("link", { name: /중수누설/ }).first()).toBeVisible() },
        { path: "/me", ready: () => expect(page.getByRole("heading", { level: 1, name: /^나$/ })).toBeVisible() },
        { path: "/me/settings", ready: () => expect(page.getByRole("group", { name: "글자 크기" })).toBeVisible() },
        { path: "/daily", ready: () => expect(page.getByRole("heading", { level: 1 })).toBeVisible() },
        { path: "/team", ready: () => expect(page.getByRole("heading", { level: 1 })).toBeVisible() },
        { path: "/login", ready: () => expect(page.getByRole("heading", { level: 1 })).toBeVisible() },
        { path: "/no-such-page-a11y", ready: () => expect(page.getByRole("heading", { level: 1 })).toBeVisible() },
      ];
      for (const s of screens) {
        await page.goto(s.path);
        await s.ready();
        await expectNoAxeViolations(page, s.path);
      }
    });

    // 관리자 화면은 로컬 모드에서 데이터 없이 안내만 열린다 (admin-*.spec.ts와 같은 방식). 공통 레이아웃·제목·안내 카드를 본다.
    test("관리자 화면: 시나리오·사건 분석·사건·그림·초대·사용자·AI 프로필 (로컬 모드 안내)", async ({ page }) => {
      const screens = [
        { path: "/admin/scenarios", title: "시나리오 검수" },
        { path: "/admin/structure", title: "사건 분석 검수" },
        { path: "/admin/events", title: "사건 관리" },
        { path: "/admin/figures", title: "그림 검수" },
        { path: "/admin/invites", title: "초대 관리" },
        { path: "/admin/users", title: "사용자 역할" },
        { path: "/admin/ai-profiles", title: "AI 프로필" },
      ];
      for (const s of screens) {
        await page.goto(s.path);
        await expect(page.getByRole("heading", { level: 1, name: s.title })).toBeVisible();
        await expect(page.getByText(/기능은 서버\(Supabase\) 연결 후에/)).toBeVisible();
        await expectNoAxeViolations(page, s.path);
      }
    });

    // 상세·필터 주소와 넓은 화면(PC 좌측 사이드바 레이아웃)도 로컬 모드에서 그려지는 만큼 본다.
    // 데이터가 있는 목록·상세·고치기 상태는 관리자 세션(Supabase)이 있어야 그려져 CI에서 열 수 없다 (06_tasklist T8.2).
    test("관리자 화면: 상세·필터 주소와 넓은 화면 (로컬 모드 안내)", async ({ page }) => {
      const paths = [
        "/admin/events?id=10000000-0000-0000-0000-000000000001",
        "/admin/events?status=review&grade=1",
        "/admin/scenarios?id=20000000-0000-0000-0000-000000000003",
        "/admin/scenarios?status=review",
        "/admin/structure?event=10000000-0000-0000-0000-000000000001",
        "/admin/figures?status=draft&page=2",
      ];
      for (const width of [412, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        for (const path of paths) {
          await page.goto(path);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expect(page.getByText(/기능은 서버\(Supabase\) 연결 후에/)).toBeVisible();
          await expectNoAxeViolations(page, `${path} · ${width}px`);
        }
      }
    });

    test("온보딩 2단계(노형·발전소)와 설정 카드 고르기 (T3.16)", async ({ page }) => {
      await page.goto("/onboarding");
      const job = page.getByRole("button", { name: /기타/ });
      await expect(async () => {
        await job.click();
        await expect(job).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
      }).toPass();
      await page.getByRole("button", { name: "다음" }).click();
      await page.getByRole("button", { name: /웨스팅하우스형/ }).click();
      await expect(page.getByRole("button", { name: /웨스팅하우스형/ })).toHaveAttribute("aria-pressed", "true");
      await expectNoAxeViolations(page, "온보딩 2단계 · 노형");
      await page.getByRole("button", { name: "발전소로" }).click();
      await page.getByRole("radio").first().check();
      await expectNoAxeViolations(page, "온보딩 2단계 · 발전소");

      await page.goto("/me/settings");
      await page.getByRole("button", { name: "바꾸기" }).click();
      await expect(page.getByRole("button", { name: "노형으로" })).toBeVisible();
      await expectNoAxeViolations(page, "설정 · 내 노형 · 발전소");
    });

    test("사건 상세 다섯 탭과 AI 조사관 시트", async ({ page }) => {
      await page.goto(`/events/${EVENT}`);
      const tabs = page.getByRole("tablist", { name: "사건 상세" }).getByRole("tab");
      await expect(tabs).toHaveCount(5);
      for (const name of ["요약", "타임라인", "원인", "그림", "원문"]) {
        await page.getByRole("tab", { name }).click();
        await expect(page.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
        await expectNoAxeViolations(page, `사건 상세 · ${name}`);
      }
      await page.getByRole("button", { name: "AI 조사관에게 묻기" }).click();
      await expect(page.getByRole("dialog", { name: "AI 조사관" })).toBeVisible();
      await expectNoAxeViolations(page, "AI 조사관 시트");
    });

    test("보고서 보기 (원본 PDF는 저장소 파일로 대신)", async ({ page }) => {
      await page.route("https://raw.githubusercontent.com/**", (route) =>
        route.fulfill({
          contentType: "application/pdf",
          headers: { "access-control-allow-origin": "*" },
          body: readFileSync(join(process.cwd(), "data/reports/2025", EVENT, `${EVENT}_조사보고서.pdf`)),
        }),
      );
      await page.goto(`/events/${EVENT}/report/investigation`);
      await expect(page.getByText(/^1 \/ 총 \d+쪽$/)).toBeVisible();
      await expectNoAxeViolations(page, "보고서 보기");
    });

    test("시뮬레이션: 시작·장면·결과 시트·출처 시트·완료 화면", async ({ page }) => {
      await page.goto(SAMPLE_SIM);
      await expect(page.getByRole("button", { name: "시작하기" })).toBeVisible();
      await expectNoAxeViolations(page, "시뮬레이션 시작");

      await page.getByRole("button", { name: "출처 정보 보기" }).click();
      await expect(page.getByRole("dialog", { name: "출처 정보" })).toBeVisible();
      await expectNoAxeViolations(page, "출처 시트");
      await page.keyboard.press("Escape");

      await page.getByRole("button", { name: "시작하기" }).click();
      await expect(page.getByRole("button", { name: new RegExp(PICKS[0]) })).toBeVisible();
      await expectNoAxeViolations(page, "장면");
      await page.getByRole("button", { name: new RegExp(PICKS[0]) }).click();
      await expect(page.getByText("실제로는…")).toBeVisible();
      await expectNoAxeViolations(page, "결과 시트");

      await page.getByRole("button", { name: "다음 →" }).click();
      for (const label of PICKS.slice(1)) {
        await page.getByRole("button", { name: new RegExp(label) }).click();
        await page.getByRole("button", { name: /^(다음 →|결과 보기)$/ }).click();
      }
      await expect(page.getByText("4개 장면 중 3개를 짚었어요")).toBeVisible();
      await expect(page.getByText("배지를 얻었어요")).toBeVisible();
      await expectNoAxeViolations(page, "완료 화면");

      await page.getByRole("button", { name: "AI 조사관에게 묻기" }).click();
      await expect(page.getByRole("dialog", { name: "AI 조사관" })).toBeVisible();
      await expectNoAxeViolations(page, "완료 화면 · AI 조사관 시트");
      await page.keyboard.press("Escape");

      // 진행이 쌓인 뒤의 나(노트·배지·레이더)와 도감
      await page.goto("/me");
      await expect(page.getByText(/18:10/)).toBeVisible();
      await expectNoAxeViolations(page, "나 (노트 있음)");
      await page.goto("/collection");
      await expect(page.locator("svg[data-card-art]")).toHaveCount(TOTAL);
      await expectNoAxeViolations(page, "도감");
    });
  });
}

test.describe("모션 줄이기 (05_UXUI 2.3)", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("완료 화면: XP는 카운트업 없이 최종값, 카드 뒤집기·토스트 애니메이션은 사실상 0", async ({ page }) => {
    await playSampleToEnd(page);
    // 카운트업이면 250ms 뒤 0부터 900ms 동안 올라가므로, 화면이 뜨자마자(0.5초 안) 최종값이어야 한다
    await expect(page.getByText("+110 XP")).toBeVisible({ timeout: 500 });
    const toast = page.getByRole("status").filter({ hasText: "배지를 얻었어요" });
    await expect(toast).toBeVisible();
    const durations = await page.evaluate(() =>
      [".animate-reward-flip", ".animate-reward-pop", ".animate-reward-rise", ".reward-rare"].flatMap((sel) =>
        Array.from(document.querySelectorAll(sel)).map((el) => {
          const cs = getComputedStyle(el);
          return { sel, duration: parseFloat(cs.animationDuration) * 1000, delay: parseFloat(cs.animationDelay) };
        }),
      ),
    );
    expect(durations.some((d) => d.sel === ".animate-reward-flip")).toBe(true);
    for (const d of durations) {
      expect(d.duration, d.sel).toBeLessThanOrEqual(1);
      expect(d.delay, d.sel).toBe(0);
    }
  });
});

test("모션 줄이기가 꺼져 있으면 카드 뒤집기 애니메이션이 그대로 돈다 (대조)", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await playSampleToEnd(page);
  await expect(page.getByText("+110 XP")).toBeVisible();
  const flip = await page.locator(".animate-reward-flip").evaluate((el) => parseFloat(getComputedStyle(el).animationDuration));
  expect(flip).toBeGreaterThan(0.1);
});

test("배지 토스트 라이브 영역은 내용이 들어오기 전부터 DOM에 있다", async ({ page }) => {
  await page.goto(SAMPLE_SIM);
  await page.getByRole("button", { name: "시작하기" }).click();
  // 장면 중: 빈 role=status가 이미 있고, 결과 시트용 aria-live 영역도 고르기 전부터 있다
  await expect(page.getByRole("status")).toHaveCount(1);
  await expect(page.getByRole("status")).toBeEmpty();
  await expect(page.locator('[aria-live="polite"]')).toHaveCount(1);
  const handle = await page.getByRole("status").elementHandle();
  for (const label of PICKS) {
    await page.getByRole("button", { name: new RegExp(label) }).click();
    await page.getByRole("button", { name: /^(다음 →|결과 보기)$/ }).click();
  }
  const toast = page.getByRole("status").filter({ hasText: "배지를 얻었어요" });
  await expect(toast).toContainText("절차 준수 · 브론즈");
  // 같은 노드에 내용이 채워졌다 (새로 만든 영역이 아니다)
  expect(await handle!.evaluate((el) => el.textContent?.includes("배지를 얻었어요"))).toBe(true);
});

test("글자 크기 '아주 크게' + 360px 화면에서도 가로로 넘치지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/me/settings");
  await page.getByText("아주 크게", { exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-font-size", "xlarge");
  const rootPx = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  expect(rootPx).toBe(20);

  const check = async (label: string) => {
    const { scrollWidth, innerWidth, clipped } = await page.evaluate(() => {
      // 글자가 잘리는 버튼·링크(내용이 상자보다 넓은데 넘침을 숨긴 경우)
      const clipped = Array.from(document.querySelectorAll("a, button, h1, h2"))
        .filter((el) => {
          const cs = getComputedStyle(el);
          return el.scrollWidth > el.clientWidth + 1 && cs.overflowX === "hidden" && !cs.textOverflow.includes("ellipsis");
        })
        .map((el) => (el.textContent ?? "").trim().slice(0, 30));
      return { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, clipped };
    });
    expect(scrollWidth, `가로 넘침 · ${label}`).toBeLessThanOrEqual(innerWidth);
    expect(clipped, `잘린 글자 · ${label}`).toEqual([]);
  };
  await check("설정");
  for (const path of ["/", "/events", `/events/${EVENT}`, "/collection", "/me", "/onboarding", "/login"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await check(path);
  }
  await playSampleToEnd(page);
  await check("완료 화면");
  // 하단 탭 4개가 한 줄에 들어가고 각 탭이 44px 이상
  await page.goto("/");
  const tabs = page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("link");
  for (const box of await Promise.all((await tabs.all()).map((t) => t.boundingBox()))) {
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  }
});

test("키보드 포커스가 눈에 보인다 (outline이 없어지지 않는다)", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /안녕하세요/ })).toBeVisible();
  const hidden: string[] = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const visible = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
      return { visible, text: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30) };
    });
    if (info && !info.visible) hidden.push(info.text);
  }
  expect(hidden).toEqual([]);
});
