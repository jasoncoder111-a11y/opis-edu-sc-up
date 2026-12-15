// T8.3 성능 점검 (04_TRD 11절: 모바일 LCP 3초 이내). CI에서 돌리지 않는 수동 측정 스크립트.
// 쓰는 법: npm run build && npx next start -p 3200  →  node scripts/perf-lcp.mjs [baseURL] [반복 횟수]
// 조건: Pixel 7 에뮬레이션, CPU 4배 감속, 네트워크 Slow 4G(Lighthouse 모바일 기본값: RTT 150ms, 1.6Mbps),
//       매 측정마다 새 컨텍스트(캐시 없음). 값은 반복 측정의 중앙값.
// 로컬 머신 기준이라 실제 기기·Vercel 운영 값과는 다르다 (운영 측정은 따로).
import { chromium, devices } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:3200";
const runs = Number(process.argv[3] ?? 3);
const BUDGET_MS = 3000;
const pages = [
  ["홈", "/"],
  ["사건 라이브러리", "/events"],
  ["사건 상세", "/events/2025-09-19_월성2호기"],
  ["시뮬레이션", "/sim/wolseong2-2025-maintenance-sample"],
];

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

async function measure(browser, path) {
  const context = await browser.newContext({ ...devices["Pixel 7"], locale: "ko-KR" });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.goto(base + encodeURI(path), { waitUntil: "load" });
  await page.waitForTimeout(1500);
  const m = await page.evaluate(
    () =>
      new Promise((resolve) => {
        let lcp = 0;
        new PerformanceObserver((l) => {
          for (const e of l.getEntries()) lcp = e.startTime;
        }).observe({ type: "largest-contentful-paint", buffered: true });
        const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
        setTimeout(() => resolve({ lcp, fcp }), 100);
      }),
  );
  await context.close();
  return m;
}

const browser = await chromium.launch();
let over = false;
console.log(`base=${base} runs=${runs} (Pixel 7, CPU x4, Slow 4G)`);
for (const [name, path] of pages) {
  const rs = [];
  for (let i = 0; i < runs; i++) rs.push(await measure(browser, path));
  const lcp = median(rs.map((r) => r.lcp));
  const fcp = median(rs.map((r) => r.fcp));
  if (lcp > BUDGET_MS) over = true;
  console.log(`${name.padEnd(10)} LCP ${Math.round(lcp)}ms  FCP ${Math.round(fcp)}ms  ${lcp > BUDGET_MS ? "초과" : "OK"}`);
}
await browser.close();
process.exit(over ? 1 : 0);
