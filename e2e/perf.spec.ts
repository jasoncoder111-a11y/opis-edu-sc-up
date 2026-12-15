// T8.3 성능: 시뮬레이션 장면 전환 300ms 이내 (04_TRD 11절). 크롬 CPU 4배 감속으로 저사양 폰을 흉내 낸다.
// 측정 구간: "다음 →" 클릭 → 다음 장면 DOM 반영 → 그다음 프레임(그려진 시점 근사).
// LCP 3초 예산은 머신·네트워크 편차가 커서 CI에 걸지 않고 scripts/perf-lcp.mjs로 따로 잰다.
import { expect, test } from "@playwright/test";

const BUDGET_MS = 300;
const PICKS = ["덮개 볼트를 풀기 시작한다", "작업을 멈추고 보고한 뒤", "해빙까지 감시할 담당"];

test("장면 전환이 300ms 안에 그려진다 (CPU 4배 감속)", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "CPU 감속은 크롬(CDP)에서만");
  await page.goto("/sim/wolseong2-2025-maintenance-sample");
  await page.getByRole("button", { name: "시작하기" }).click();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

  const times: number[] = [];
  for (const [i, label] of PICKS.entries()) {
    await page.getByRole("button", { name: new RegExp(label) }).click();
    await expect(page.getByRole("button", { name: "다음 →" })).toBeVisible();
    const ms = await page.evaluate(
      (next) =>
        new Promise<number>((resolve) => {
          const progress = () => document.querySelector('[aria-label^="진행 "]')?.getAttribute("aria-label");
          const button = [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "다음 →")!;
          const t0 = performance.now();
          const done = () => requestAnimationFrame(() => setTimeout(() => resolve(performance.now() - t0)));
          const obs = new MutationObserver(() => {
            if (progress()?.startsWith(`진행 ${next} `)) {
              obs.disconnect();
              done();
            }
          });
          obs.observe(document.body, { subtree: true, childList: true, attributes: true });
          button.click();
        }),
      i + 2,
    );
    times.push(ms);
  }
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  console.log(`장면 전환(ms, CPU x4): ${times.map((t) => Math.round(t)).join(", ")}`);
  for (const t of times) expect(t).toBeLessThan(BUDGET_MS);
});
