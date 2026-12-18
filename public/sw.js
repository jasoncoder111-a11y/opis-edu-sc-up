/*
 * 나라면 서비스 워커 (T3.12, 04_TRD 10·11절). 손으로 쓴 작은 파일이다(플러그인 없음).
 *
 * 하는 일
 * - 사건 화면(/events/<id>) 최근 3개, 시뮬레이션 화면(/sim/<id>) 최근 3개의 HTML을 저장해 오프라인에서 연다.
 * - 그 화면이 쓰는 /_next/static 파일(이름에 해시가 붙어 바뀌지 않음)과 아이콘을 저장한다.
 * - 화면 요청은 항상 네트워크 먼저. 저장본은 네트워크가 실패할 때만 쓴다 → 온라인이면 언제나 최신 화면.
 * - 저장본도 없으면 오프라인 안내(배너 문구 + 저장된 사건 목록)를 보여 준다.
 *
 * 하지 않는 일 (보안)
 * - GET이 아닌 요청, 다른 출처(Supabase·서명 URL·GitHub), /api/*, /admin*, /auth/*, /login, RSC·프리페치 요청,
 *   쿼리에 서명·토큰이 붙은 주소는 건드리지 않는다.
 * - 저장하는 화면 HTML에서 Storage 서명 URL 토큰은 지운다(redactSignedUrls).
 * - 로그아웃(/auth/signout)·로그인 화면 이동·로그인으로 돌려보내진 응답이 보이면 저장한 화면을 모두 지운다.
 *
 * 끄기: NEXT_PUBLIC_SW_DISABLED=1로 다시 배포하면 등록 코드가 이 워커를 해제하고 저장본을 지운다(04_TRD 10절).
 * 판정 함수는 이 파일 안의 순수 함수이고 src/features/pwa/sw.test.ts가 이 파일을 그대로 읽어 시험한다.
 */

const SW_VERSION = "v1";
const CACHE_PREFIX = "naramyeon-";
const PAGE_CACHE = { event: `${CACHE_PREFIX}events-${SW_VERSION}`, sim: `${CACHE_PREFIX}sim-${SW_VERSION}` };
const STATIC_CACHE = `${CACHE_PREFIX}static-${SW_VERSION}`;
const MAX_PAGES = 3;
const MAX_STATIC = 120;
const FRESH_MS = 60 * 1000;
const STAMP_HEADER = "x-naramyeon-cached-at";
const OFFLINE_TEXT = "오프라인 · 저장된 사건만 볼 수 있어요";

/** 서명·토큰이 붙은 주소 (어디서 오든 저장하지 않는다) */
const SECRET_PARAM = /^(token|access_token|refresh_token|code|signature|sig|x-amz-.*|x-goog-.*|expires)$/i;

/**
 * 요청을 분류한다 (순수).
 * @param {{ url: string, method: string, mode?: string, headers?: { get(name: string): string | null } }} req
 * @param {string} origin 서비스 워커 출처
 * @returns {"event" | "sim" | "navigate" | "static" | "signout" | "login" | "bypass"}
 *   navigate = 저장하지 않는 그 밖의 화면 이동(네트워크 그대로, 실패할 때만 오프라인 안내)
 */
function classifyRequest(req, origin) {
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return "bypass";
  }
  if (url.origin !== origin) return "bypass";
  const path = url.pathname;
  if (req.method === "POST" && path === "/auth/signout") return "signout";
  if (req.method !== "GET") return "bypass";
  for (const key of url.searchParams.keys()) if (SECRET_PARAM.test(key) || key === "_rsc") return "bypass";
  const h = req.headers;
  if (h && (h.get("RSC") || h.get("Next-Router-Prefetch") || h.get("Next-Action") || h.get("Range"))) return "bypass";
  if (/^\/(api|admin|auth)(\/|$)/.test(path)) return "bypass";
  if (path === "/login" || path.startsWith("/login/")) return req.mode === "navigate" ? "login" : "bypass";
  if (path.startsWith("/_next/static/") || path.startsWith("/icons/") || path === "/icon.svg") return "static";
  if (req.mode !== "navigate") return "bypass";
  return (!url.search && pageKind(path)) || "navigate";
}

/** /events/<id>·/sim/<id> 한 단계만 (보고서 보기 /events/<id>/report/... 는 PDF라 빼고) */
function pageKind(path) {
  if (/^\/events\/[^/]+\/?$/.test(path)) return "event";
  if (/^\/sim\/[^/]+\/?$/.test(path)) return "sim";
  return null;
}

/** 저장 열쇠: 같은 출처 경로만 (쿼리·해시 제거, 끝 / 제거) */
function pageKey(urlString) {
  const u = new URL(urlString);
  const path = u.pathname.length > 1 ? u.pathname.replace(/\/$/, "") : u.pathname;
  return u.origin + path;
}

/** 저장해도 되는 화면 응답인가 (순수): 같은 출처, 200, 리다이렉트 아님, HTML */
function isCacheablePage(res) {
  if (!res || res.type !== "basic" || res.status !== 200 || res.redirected) return false;
  const type = (res.headers.get("Content-Type") || "").toLowerCase();
  return type.startsWith("text/html");
}

/** 응답이 로그인 화면으로 돌려보내졌는가 (세션 만료 → 저장본 지우기) */
function landedOnLogin(res) {
  try {
    return Boolean(res && res.redirected && new URL(res.url).pathname === "/login");
  } catch {
    return false;
  }
}

/**
 * 최근 MAX_PAGES개만 남길 때 지울 열쇠 (순수). keys는 오래된 것부터 (Cache.keys() 넣은 순서).
 * @param {string[]} keys
 * @param {number} max
 */
function keysToEvict(keys, max) {
  return keys.length > max ? keys.slice(0, keys.length - max) : [];
}

/** 방금(FRESH_MS 안) 저장한 화면이면 다시 받지 않는다 (순수) */
function isFresh(stamp, now) {
  const t = Number(stamp);
  return Number.isFinite(t) && t > 0 && now - t >= 0 && now - t < FRESH_MS;
}

/** HTML이 쓰는 /_next/static 파일 경로 (순수, 같은 출처만, 최대 60개) */
function extractStaticAssets(html) {
  const out = new Set();
  for (const m of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"?#]+)"/g)) {
    if (!m[1].includes("..")) out.add(m[1]);
    if (out.size >= 60) break;
  }
  return [...out];
}

/**
 * 저장할 HTML에서 Storage 서명 URL의 토큰을 지운다 (순수). 그림 서명 URL(1시간)이 화면 HTML·RSC 데이터에
 * 글자로 들어 있어서, 저장본에는 토큰 없는 주소만 남긴다. 그림 파일 자체는 다른 출처라 처음부터 저장하지 않는다.
 */
function redactSignedUrls(html) {
  return html.replace(/(\/storage\/v1\/object\/sign\/[^"'\s<>?\\]+\?token=)[A-Za-z0-9._~%-]+/g, "$1redacted");
}

/** <title> 글자 (순수) */
function extractTitle(html) {
  const m = /<title[^>]*>([^<]*)<\/title>/i.exec(html);
  return m ? decodeEntities(m[1]).trim() : "";
}

function decodeEntities(s) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * 저장본이 없는 화면을 오프라인에서 열 때의 안내 (순수). 05_UXUI 7절 배너 문구 + 저장된 사건·시뮬레이션 링크.
 * @param {{ href: string, title: string, kind: "event" | "sim" }[]} items 같은 출처 경로만
 */
function buildOfflineHtml(items) {
  const safe = items.filter((i) => pageKind(i.href));
  const li = (i) =>
    `<li><a href="${escapeHtml(i.href)}">${escapeHtml(i.kind === "sim" ? "▶ " : "")}${escapeHtml(i.title || i.href)}</a></li>`;
  const list = safe.length
    ? `<ul>${safe.map(li).join("")}</ul>`
    : "<p>저장된 사건이 없어요. 인터넷에 연결되면 다시 열어 주세요.</p>";
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>오프라인 · 나라면</title><style>
:root{color-scheme:light dark;--bg:#f7f8fa;--ink:#111827;--sub:#6b7280;--line:#e5e7eb;--bar:#e5e7eb;--link:#3b5bfd}
@media (prefers-color-scheme:dark){:root{--bg:#0b0f17;--ink:#e5e7eb;--sub:#9ca3af;--line:#273142;--bar:#273142;--link:#8b9eff}}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 system-ui,sans-serif}
.bar{background:var(--bar);color:var(--ink);text-align:center;padding:8px 16px;font-size:13px}
main{max-width:36rem;margin:0 auto;padding:16px}ul{list-style:none;padding:0}
li a{display:block;min-height:48px;padding:12px 0;border-bottom:1px solid var(--line);color:var(--link);text-decoration:none}
p{color:var(--sub)}</style></head><body><div class="bar" role="status">${escapeHtml(OFFLINE_TEXT)}</div><main><h1 style="font-size:20px">저장된 사건</h1>${list}</main></body></html>`;
}

/* ---------- 여기부터 브라우저에서만 도는 부분 ---------- */

async function stampedCopy(res) {
  // 본문을 바꿨으니 길이·압축 헤더는 버리고 종류·저장 시각만 남긴다
  const headers = new Headers({ "Content-Type": res.headers.get("Content-Type") || "text/html; charset=utf-8" });
  headers.set(STAMP_HEADER, String(Date.now()));
  const body = redactSignedUrls(await res.clone().text());
  return { body, response: new Response(body, { status: 200, headers }) };
}

/** 화면 HTML을 저장하고 최근 3개만 남긴다. 그 화면의 정적 파일도 받아 둔다 */
async function storePage(kind, key, res) {
  const cache = await caches.open(PAGE_CACHE[kind]);
  const { body, response } = await stampedCopy(res);
  await cache.delete(key); // 다시 넣어 가장 최근으로
  await cache.put(key, response);
  const keys = (await cache.keys()).map((r) => r.url);
  await Promise.all(keysToEvict(keys, MAX_PAGES).map((k) => cache.delete(k)));
  await precacheStatic(extractStaticAssets(body));
}

async function precacheStatic(paths) {
  if (!paths.length) return;
  const cache = await caches.open(STATIC_CACHE);
  await Promise.all(
    paths.map(async (p) => {
      if (await cache.match(p, { ignoreSearch: true })) return;
      try {
        const res = await fetch(p, { credentials: "same-origin" });
        if (res.ok && res.type === "basic") await cache.put(p, res);
      } catch {
        /* 다음에 다시 */
      }
    }),
  );
  await trimStatic(cache);
}

async function trimStatic(cache) {
  const keys = (await cache.keys()).map((r) => r.url);
  await Promise.all(keysToEvict(keys, MAX_STATIC).map((k) => cache.delete(k)));
}

/** 저장한 화면(사용자 세션으로 그린 것)을 모두 지운다. 정적 파일은 누구에게나 같아서 둔다 */
async function clearPages() {
  await Promise.all(Object.values(PAGE_CACHE).map((n) => caches.delete(n)));
}

async function savedItems() {
  const items = [];
  for (const kind of /** @type {const} */ (["event", "sim"])) {
    const cache = await caches.open(PAGE_CACHE[kind]);
    for (const req of (await cache.keys()).reverse()) {
      const res = await cache.match(req);
      const title = res ? extractTitle(await res.text()) : "";
      items.push({ href: new URL(req.url).pathname, title, kind });
    }
  }
  return items;
}

async function handlePage(event, kind) {
  const key = pageKey(event.request.url);
  try {
    const res = await fetch(event.request);
    if (landedOnLogin(res)) event.waitUntil(clearPages());
    else if (kind && isCacheablePage(res)) event.waitUntil(storePage(kind, key, res.clone()));
    return res;
  } catch (err) {
    if (kind) {
      const hit = await caches.match(key, { cacheName: PAGE_CACHE[kind] });
      if (hit) return hit;
    }
    if (event.request.mode === "navigate") {
      return new Response(buildOfflineHtml(await savedItems()), {
        status: 503,
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    throw err;
  }
}

async function handleStatic(event) {
  const cache = await caches.open(STATIC_CACHE);
  // 이름에 해시가 붙은 파일이라 배포 표시 쿼리(Vercel ?dpl=)는 무시하고 찾는다
  const hit = await cache.match(event.request, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(event.request);
  if (res.ok && res.type === "basic") {
    event.waitUntil(cache.put(event.request, res.clone()).then(() => trimStatic(cache)));
  }
  return res;
}

/** 클라이언트 화면 이동(RSC)은 문서 요청이 아니라서, 화면이 "이 주소를 봤다"고 알려 주면 HTML을 받아 둔다 */
async function rememberVisit(path) {
  if (typeof path !== "string" || !path.startsWith("/")) return;
  const url = new URL(path, self.location.origin);
  const kind = pageKind(url.pathname);
  if (!kind || url.search) return;
  const key = pageKey(url.href);
  const cache = await caches.open(PAGE_CACHE[kind]);
  const old = await cache.match(key);
  if (old && isFresh(old.headers.get(STAMP_HEADER), Date.now())) return;
  try {
    const res = await fetch(url.href, { credentials: "same-origin", headers: { Accept: "text/html" } });
    if (landedOnLogin(res)) await clearPages();
    else if (isCacheablePage(res)) await storePage(kind, key, res);
  } catch {
    /* 오프라인이면 그만 */
  }
}

if (typeof self !== "undefined" && typeof self.addEventListener === "function" && typeof caches !== "undefined") {
  self.addEventListener("install", () => self.skipWaiting());

  self.addEventListener("activate", (event) => {
    const keep = new Set([...Object.values(PAGE_CACHE), STATIC_CACHE]);
    event.waitUntil(
      caches
        .keys()
        .then((names) => Promise.all(names.filter((n) => n.startsWith(CACHE_PREFIX) && !keep.has(n)).map((n) => caches.delete(n))))
        .then(() => self.clients.claim()),
    );
  });

  self.addEventListener("fetch", (event) => {
    const kind = classifyRequest(event.request, self.location.origin);
    if (kind === "signout") {
      event.waitUntil(clearPages()); // 요청은 그대로 서버로
      return;
    }
    if (kind === "login") {
      event.waitUntil(clearPages());
      return;
    }
    if (kind === "static") return event.respondWith(handleStatic(event));
    if (kind === "event" || kind === "sim") return event.respondWith(handlePage(event, kind));
    if (kind === "navigate") return event.respondWith(handlePage(event, null));
    // bypass: 손대지 않는다 (브라우저 기본 동작)
  });

  self.addEventListener("message", (event) => {
    const data = event.data;
    if (data && typeof data === "object" && data.type === "visit") event.waitUntil(rememberVisit(data.path));
  });
}
