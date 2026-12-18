/**
 * public/sw.js 판정 함수 시험 (T3.12). 워커 파일을 그대로 읽어 브라우저 API 없이 순수 함수만 부른다.
 * (self·caches가 없으면 이벤트 등록 부분은 건너뛴다)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { SESSION_MARKER_ATTR, SW_CACHE_PREFIX } from "./swMode";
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
    for (const url of ["/api/rag", "/api/mascot/po_01", "/api/reports/x/investigation", "/admin", "/admin/review", "/auth/other?code=1"]) {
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

  it("로그아웃·로그인 화면·메일 링크 도착은 저장본 지우기 신호", () => {
    expect(classify({ url: "/auth/signout", method: "POST" })).toBe("clear");
    expect(classify({ url: "/login" })).toBe("clear");
    expect(classify({ url: "/login?next=/me" })).toBe("clear");
    expect(classify({ url: "/login", mode: "cors" })).toBe("bypass");
    expect(classify({ url: "/auth/callback?code=abc" })).toBe("clear");
    expect(classify({ url: "/auth/callback?token_hash=x&type=invite" })).toBe("clear");
    expect(classify({ url: "/auth/callback?code=abc", mode: "cors" })).toBe("bypass");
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

  it("게시를 내린 화면(404·410)은 지우기 대상", () => {
    const gone = sw("isGone");
    expect(gone({ status: 404 })).toBe(true);
    expect(gone({ status: 410 })).toBe(true);
    expect(gone({ status: 200 })).toBe(false);
    expect(gone({ status: 500 })).toBe(false); // 서버 오류는 저장본을 지우지 않는다
    expect(gone(null)).toBe(false);
  });

  it("세션 표시가 로그인·로컬 모드일 때만 저장한다", () => {
    const marker = sw("sessionMarkerOf");
    const allows = sw("sessionAllowsStore");
    expect(marker(`<span hidden="" ${SESSION_MARKER_ATTR}="1"></span>`)).toBe("1");
    expect(marker(`<span ${SESSION_MARKER_ATTR}="local"></span>`)).toBe("local");
    expect(marker(`<span ${SESSION_MARKER_ATTR}="0"></span>`)).toBe("0");
    expect(marker("<p>표시 없음</p>")).toBe(null);
    expect(allows("1")).toBe(true);
    expect(allows("local")).toBe(true);
    expect(allows("0")).toBe(false);
    expect(allows(null)).toBe(false);
  });

  it("7일 지난 저장본은 쓰지 않는다", () => {
    const expired = sw("isExpired");
    const day = 24 * 60 * 60 * 1000;
    const now = 100 * day;
    expect(expired(String(now - day), now)).toBe(false);
    expect(expired(String(now - 7 * day + 1000), now)).toBe(false);
    expect(expired(String(now - 8 * day), now)).toBe(true);
    expect(expired(null, now)).toBe(true);
    expect(expired("abc", now)).toBe(true);
    expect(expired(String(now + day), now)).toBe(true); // 미래 시각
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

  it("토큰 값은 어느 꼴이든 저장본에서 지운다", () => {
    const redact = (h: string): string => sw("redactTokens")(h);
    const forms = [
      "https://abc.supabase.co/storage/v1/object/sign/figures/2025/a.png?token=eyJhbGci.OiJ.IUz-I1_NiIs",
      "https://abc.supabase.co/storage/v1/render/image/sign/figures/a.png?token=eyJ.abc&width=300",
      "https://abc.supabase.co/storage/v1/object/sign/a.png?download=1&token=eyJ.abc",
      "/x?download=1&amp;token=eyJ.abc",
      "/x?download=1\\u0026token=eyJ.abc",
      "/_next/image?url=https%3A%2F%2Fabc.supabase.co%2Fstorage%2Fv1%2Fobject%2Fsign%2Fa.png%3Ftoken%3DeyJ.abc&w=640",
      "/x?a=1%26token%3DeyJ.abc",
      "/x?TOKEN=eyJ.abc",
    ];
    for (const f of forms) {
      const out = redact(f);
      expect(out, f).not.toContain("eyJ");
      expect(out, f).toMatch(/token(=|%3D)redacted/i);
    }
    // RSC 데이터 안(JSON 문자열)도
    const rsc = `self.__next_f.push([1,"{\\"src\\":\\"https://abc.supabase.co/storage/v1/object/sign/figures/b.png?token=eyJ.abc\\"}"])`;
    expect(redact(rsc)).not.toContain("eyJ");
    // 다른 매개변수·공개 주소는 그대로
    expect(redact("/storage/v1/object/public/a.png?width=3")).toBe("/storage/v1/object/public/a.png?width=3");
    expect(redact("/x?mytoken=abc")).toBe("/x?mytoken=abc");
    expect(redact("/x?width=1&w=2")).toBe("/x?width=1&w=2");
  });

  it("화면이 알려 준 경로는 같은 출처 사건·시뮬레이션만", () => {
    const target = (p: unknown) => sw("visitTarget")(p, ORIGIN);
    expect(target("/events/abc")).toEqual({ kind: "event", key: `${ORIGIN}/events/abc` });
    expect(target("/sim/s-1/")).toEqual({ kind: "sim", key: `${ORIGIN}/sim/s-1` });
    for (const bad of ["//evil.example/events/a", "/\\evil.example/events/a", "/\\/evil.example/sim/a", "https://evil.example/events/a",
      "events/a", "/events/a?x=1", "/admin", "/api/rag", "/events/a/report/investigation", 42, null, undefined]) {
      expect(target(bad), String(bad)).toBe(null);
    }
  });

  it("정적 파일 정리: 저장한 화면이 쓰는 파일은 남긴다", () => {
    const evict = sw("staticKeysToEvict");
    const k = (n: string) => `${ORIGIN}/_next/static/chunks/${n}.js`;
    const keys = ["a", "b", "c", "d", "e"].map(k);
    expect(evict(keys, new Set(), 5)).toEqual([]);
    expect(evict(keys, new Set(), 3)).toEqual([k("a"), k("b")]);
    expect(evict(keys, new Set(["/_next/static/chunks/a.js"]), 3)).toEqual([k("b"), k("c")]);
    // 전부 보호되면 아무것도 지우지 않는다
    expect(evict(keys, new Set(["a", "b", "c", "d", "e"].map((n) => `/_next/static/chunks/${n}.js`)), 3)).toEqual([]);
    expect(sw("isImmutableStatic")("/_next/static/chunks/a.js")).toBe(true);
    expect(sw("isImmutableStatic")("/icons/icon-192.png")).toBe(false);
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
    expect(sw("SESSION_ATTR")).toBe(SESSION_MARKER_ATTR);
  });
});
