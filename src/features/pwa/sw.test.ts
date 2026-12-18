/**
 * public/sw.js 판정 함수 시험 (T3.12). 워커 파일을 그대로 읽어 브라우저 API 없이 순수 함수만 부른다.
 * (self·caches가 없으면 이벤트 등록 부분은 건너뛴다)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { SW_CACHE_PREFIX } from "./swMode";
import { OFFLINE_BANNER_TEXT } from "./onlineStatus";

const code = readFileSync(resolve(__dirname, "../../../public/sw.js"), "utf8");
const ctx = vm.createContext({ URL });
vm.runInContext(code, ctx);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sw = (expr: string): any => vm.runInContext(expr, ctx);

const ORIGIN = "https://naramyeon.example";
type Req = { url: string; method?: string; mode?: string; headers?: Record<string, string> };
const classify = (r: Req): string =>
  sw("classifyRequest")(
    {
      url: r.url.startsWith("http") ? r.url : ORIGIN + r.url,
      method: r.method ?? "GET",
      mode: r.mode ?? "navigate",
      headers: { get: (k: string) => r.headers?.[k] ?? null },
    },
    ORIGIN,
  );

describe("서비스 워커 요청 분류", () => {
  it("사건·시뮬레이션 화면 이동만 저장 대상", () => {
    expect(classify({ url: "/events/2025-09-19_%EC%9B%94%EC%84%B12%ED%98%B8%EA%B8%B0" })).toBe("event");
    expect(classify({ url: "/events/abc/" })).toBe("event");
    expect(classify({ url: "/sim/s-1" })).toBe("sim");
    expect(classify({ url: "/events" })).toBe("navigate");
    expect(classify({ url: "/" })).toBe("navigate");
    expect(classify({ url: "/me" })).toBe("navigate");
    // 보고서 보기(PDF)는 저장하지 않는다
    expect(classify({ url: "/events/abc/report/investigation" })).toBe("navigate");
    // 쿼리가 붙은 화면은 저장하지 않는다
    expect(classify({ url: "/events/abc?tab=1" })).toBe("navigate");
  });

  it("API·관리자·인증·다른 출처·GET 아닌 요청은 손대지 않는다", () => {
    for (const url of ["/api/rag", "/api/mascot/po_01", "/api/reports/x/investigation", "/admin", "/admin/review", "/auth/callback?code=1"]) {
      expect(classify({ url })).toBe("bypass");
      expect(classify({ url, mode: "cors" })).toBe("bypass");
    }
    expect(classify({ url: "https://abc.supabase.co/storage/v1/object/sign/figures/a.png?token=x", mode: "no-cors" })).toBe("bypass");
    expect(classify({ url: "https://raw.githubusercontent.com/x" })).toBe("bypass");
    expect(classify({ url: "/events/abc", method: "POST" })).toBe("bypass");
    expect(classify({ url: "/sim/s-1", method: "POST", headers: { "Next-Action": "abc" } })).toBe("bypass");
  });

  it("RSC·프리페치·서명 쿼리 요청은 손대지 않는다", () => {
    expect(classify({ url: "/events/abc?_rsc=1x2", mode: "cors" })).toBe("bypass");
    expect(classify({ url: "/events/abc", mode: "cors", headers: { RSC: "1" } })).toBe("bypass");
    expect(classify({ url: "/events/abc", mode: "cors", headers: { "Next-Router-Prefetch": "1" } })).toBe("bypass");
    expect(classify({ url: "/events/abc?token=secret" })).toBe("bypass");
    expect(classify({ url: "/_next/static/chunks/a.js?X-Amz-Signature=1", mode: "no-cors" })).toBe("bypass");
  });

  it("정적 파일과 아이콘은 static", () => {
    expect(classify({ url: "/_next/static/chunks/app-123.js", mode: "no-cors" })).toBe("static");
    expect(classify({ url: "/_next/static/css/a.css", mode: "no-cors" })).toBe("static");
    expect(classify({ url: "/icons/icon-192.png", mode: "no-cors" })).toBe("static");
    expect(classify({ url: "/icon.svg", mode: "no-cors" })).toBe("static");
    // 이미지 최적화·그림 주소는 저장하지 않는다
    expect(classify({ url: "/_next/image?url=x", mode: "no-cors" })).toBe("bypass");
  });

  it("로그아웃·로그인 화면은 저장본 지우기 신호", () => {
    expect(classify({ url: "/auth/signout", method: "POST" })).toBe("signout");
    expect(classify({ url: "/login" })).toBe("login");
    expect(classify({ url: "/login?next=/me" })).toBe("login");
    expect(classify({ url: "/login", mode: "cors" })).toBe("bypass");
  });
});

describe("저장 규칙", () => {
  it("열쇠는 경로만 (쿼리·해시·끝 / 제거)", () => {
    expect(sw("pageKey")(`${ORIGIN}/events/abc/?x=1#y`)).toBe(`${ORIGIN}/events/abc`);
    expect(sw("pageKey")(`${ORIGIN}/`)).toBe(`${ORIGIN}/`);
  });

  it("최근 3개만 남긴다 (오래된 것부터 지움)", () => {
    const evict = sw("keysToEvict");
    expect(evict(["a", "b"], 3)).toEqual([]);
    expect(evict(["a", "b", "c"], 3)).toEqual([]);
    expect(evict(["a", "b", "c", "d", "e"], 3)).toEqual(["a", "b"]);
    expect(sw("MAX_PAGES")).toBe(3);
  });

  it("같은 출처 200 HTML만 저장한다", () => {
    const ok = sw("isCacheablePage");
    const res = (o: Partial<{ type: string; status: number; redirected: boolean; ct: string }>) => ({
      type: o.type ?? "basic",
      status: o.status ?? 200,
      redirected: o.redirected ?? false,
      headers: { get: () => o.ct ?? "text/html; charset=utf-8" },
    });
    expect(ok(res({}))).toBe(true);
    expect(ok(res({ status: 404 }))).toBe(false);
    expect(ok(res({ status: 500 }))).toBe(false);
    expect(ok(res({ redirected: true }))).toBe(false);
    expect(ok(res({ type: "opaqueredirect", status: 0 }))).toBe(false);
    expect(ok(res({ type: "cors" }))).toBe(false);
    expect(ok(res({ ct: "application/json" }))).toBe(false);
    expect(ok(null)).toBe(false);
  });

  it("로그인으로 돌려보내진 응답을 알아본다", () => {
    const landed = sw("landedOnLogin");
    expect(landed({ redirected: true, url: `${ORIGIN}/login?next=/me` })).toBe(true);
    expect(landed({ redirected: false, url: `${ORIGIN}/login` })).toBe(false);
    expect(landed({ redirected: true, url: `${ORIGIN}/events/a` })).toBe(false);
  });

  it("방금 저장한 화면은 다시 받지 않는다", () => {
    const fresh = sw("isFresh");
    expect(fresh(String(1_000_000), 1_000_000 + 30_000)).toBe(true);
    expect(fresh(String(1_000_000), 1_000_000 + 61_000)).toBe(false);
    expect(fresh(null, 1)).toBe(false);
    expect(fresh("x", 1)).toBe(false);
    expect(fresh(String(2_000), 1_000)).toBe(false); // 시계가 거꾸로면 다시 받는다
  });

  it("HTML이 쓰는 같은 출처 정적 파일만 고른다", () => {
    const html = `<link rel="stylesheet" href="/_next/static/css/a.css"/><script src="/_next/static/chunks/b.js" async></script>
      <script src="/_next/static/chunks/b.js"></script><script src="https://cdn.example/x.js"></script><img src="/_next/static/../x"/>`;
    expect(sw("extractStaticAssets")(html)).toEqual(["/_next/static/css/a.css", "/_next/static/chunks/b.js"]);
  });

  it("서명 URL 토큰은 저장본에서 지운다", () => {
    const html = `<img src="https://abc.supabase.co/storage/v1/object/sign/figures/2025/a.png?token=eyJhbGci.OiJ.IUz-I1_NiIs"/>
      <script>self.__next_f.push([1,"{\\"src\\":\\"https://abc.supabase.co/storage/v1/object/sign/figures/b.png?token=eyJ.abc\\"}"])</script>`;
    const out: string = sw("redactSignedUrls")(html);
    expect(out).not.toContain("eyJ");
    expect(out).toContain("/storage/v1/object/sign/figures/2025/a.png?token=redacted");
    expect(out).toContain("/storage/v1/object/sign/figures/b.png?token=redacted");
    // 공개 주소는 그대로
    expect(sw("redactSignedUrls")("/storage/v1/object/public/a.png")).toBe("/storage/v1/object/public/a.png");
  });
});

describe("오프라인 안내", () => {
  it("배너 문구가 화면 배너와 같다 (05_UXUI 7절)", () => {
    expect(sw("OFFLINE_TEXT")).toBe(OFFLINE_BANNER_TEXT);
    expect(OFFLINE_BANNER_TEXT).toBe("오프라인 · 저장된 사건만 볼 수 있어요");
  });

  it("저장된 사건·시뮬레이션 링크를 보여 주고 글자를 이스케이프한다", () => {
    const html: string = sw("buildOfflineHtml")([
      { href: "/events/a", title: "월성2호기 <정지>", kind: "event" },
      { href: "/sim/s-1", title: "", kind: "sim" },
      { href: "javascript:alert(1)", title: "x", kind: "event" },
      { href: "/admin", title: "관리", kind: "event" },
    ]);
    expect(html).toContain('lang="ko"');
    expect(html).toContain(OFFLINE_BANNER_TEXT);
    expect(html).toContain('<a href="/events/a">월성2호기 &lt;정지&gt;</a>');
    expect(html).toContain('href="/sim/s-1"');
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("/admin");
    expect(sw("buildOfflineHtml")([])).toContain("저장된 사건이 없어요");
  });

  it("제목을 읽는다", () => {
    expect(sw("extractTitle")("<html><head><title>월성 &amp; 고리 · 나라면</title></head>")).toBe("월성 & 고리 · 나라면");
    expect(sw("extractTitle")("<p>x</p>")).toBe("");
  });
});

describe("캐시 이름", () => {
  it("화면 코드와 워커가 같은 접두어를 쓴다 (끄기 스위치가 지울 수 있게)", () => {
    expect(sw("CACHE_PREFIX")).toBe(SW_CACHE_PREFIX);
    const names: string[] = [...Object.values(sw("PAGE_CACHE") as Record<string, string>), sw("STATIC_CACHE")];
    for (const n of names) expect(n.startsWith(SW_CACHE_PREFIX)).toBe(true);
  });
});
