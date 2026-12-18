/*
 * 나라면 서비스 워커 (T3.12, 04_TRD 10·11절). 손으로 쓴 작은 파일이다(플러그인 없음).
 *
 * 하는 일
 * - 사건 화면(/events/<id>) 최근 3개, 시뮬레이션 화면(/sim/<id>) 최근 3개의 HTML을 저장해 오프라인에서 연다.
 * - 그 화면이 쓰는 /_next/static 파일(이름에 해시가 붙어 바뀌지 않음)과 아이콘을 저장한다.
 * - 화면 요청은 항상 네트워크 먼저. 저장본은 네트워크가 실패할 때만, 저장한 지 7일 안의 것만 쓴다.
 * - 저장본도 없으면 오프라인 안내(배너 문구 + 저장된 사건 목록)를 보여 준다.
 *
 * 하지 않는 일 (보안)
 * - GET이 아닌 요청, 다른 출처(Supabase·서명 URL·GitHub), /api/*, /admin*, /auth/*, /login, RSC·프리페치 요청,
 *   쿼리에 서명·토큰이 붙은 주소는 건드리지 않는다.
 * - 저장하는 화면 HTML에서 토큰 값은 지운다(redactTokens).
 * - 화면에 세션 표시(data-naramyeon-session, features/pwa/SessionMarker)가 "1"(로그인)·"local"(로컬 모드)이 아니면
 *   세션이 끊긴 것으로 보고 저장한 화면을 모두 지운다. 로그아웃(/auth/signout)·로그인 화면·/auth/callback(계정 바꿈)도 같다.
 * - 게시를 내린 화면(404·410)은 그 저장본을 지운다.
 *
 * 끄기: 04_TRD 11절 "되돌리기" (자기 해제 워커로 이 파일 바꾸기, 또는 NEXT_PUBLIC_SW_DISABLED=1).
 * 판정 함수는 이 파일 안의 순수 함수이고 src/features/pwa/sw.test.ts가 이 파일을 그대로 읽어 시험한다.
 */

const SW_VERSION = "v1";
const CACHE_PREFIX = "naramyeon-";
const PAGE_CACHE = { event: `${CACHE_PREFIX}events-${SW_VERSION}`, sim: `${CACHE_PREFIX}sim-${SW_VERSION}` };
const STATIC_CACHE = `${CACHE_PREFIX}static-${SW_VERSION}`;
const MAX_PAGES = 3;
const MAX_STATIC = 120;
const FRESH_MS = 60 * 1000;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const STAMP_HEADER = "x-naramyeon-cached-at";
const SESSION_ATTR = "data-naramyeon-session";
const OFFLINE_TEXT = "오프라인 · 저장된 사건만 볼 수 있어요";

/** 서명·토큰이 붙은 주소 (어디서 오든 저장하지 않는다) */
const SECRET_PARAM = /^(token|access_token|refresh_token|code|signature|sig|x-amz-.*|x-goog-.*|expires)$/i;

/**
 * 요청을 분류한다 (순수).
 * @param {{ url: string, method: string, mode?: string, headers?: { get(name: string): string | null } }} req
 * @param {string} origin 서비스 워커 출처
 * @returns {"event" | "sim" | "navigate" | "static" | "clear" | "bypass"}
 *   navigate = 저장하지 않는 그 밖의 화면 이동(네트워크 그대로, 실패할 때만 오프라인 안내)
 *   clear = 요청은 그대로 두고 저장한 화면을 지운다(로그아웃·로그인 화면·계정 바꿈)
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
  if (req.method === "POST" && path === "/auth/signout") return "clear";
  if (req.method !== "GET") return "bypass";
  // 메일 링크 도착(계정이 바뀔 수 있음): 쿼리에 코드가 있어도 지우기 신호만 낸다(응답은 건드리지 않음)
  if (req.mode === "navigate" && path === "/auth/callback") return "clear";
  for (const key of url.searchParams.keys()) if (SECRET_PARAM.test(key) || key === "_rsc") return "bypass";
  const h = req.headers;
  if (h && (h.get("RSC") || h.get("Next-Router-Prefetch") || h.get("Next-Action") || h.get("Range"))) return "bypass";
  if (/^\/(api|admin|auth)(\/|$)/.test(path)) return "bypass";
  if (path === "/login" || path.startsWith("/login/")) return req.mode === "navigate" ? "clear" : "bypass";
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

/** 이름에 해시가 붙어 바뀌지 않는 파일 (그 밖의 아이콘은 저장본을 주고 뒤에서 새로 받는다) */
function isImmutableStatic(path) {
  return path.startsWith("/_next/static/");
}

/** 저장 열쇠: 같은 출처 경로만 (쿼리·해시 제거, 끝 / 제거) */
function pageKey(urlString) {
  const u = new URL(urlString);
  const path = u.pathname.length > 1 ? u.pathname.replace(/\/$/, "") : u.pathname;
  return u.origin + path;
}

/**
 * 화면이 알려 준 경로를 저장 대상 주소로 바꾼다 (순수). 같은 출처·사건/시뮬레이션·쿼리 없음만, 아니면 null.
 * "//evil"·"/\\evil"처럼 다른 호스트로 풀리는 경로는 출처 검사에서 걸러진다.
 */
function visitTarget(path, origin) {
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  let url;
  try {
    url = new URL(path, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin || url.search) return null;
  const kind = pageKind(url.pathname);
  return kind ? { kind, key: pageKey(url.href) } : null;
}

/** 저장해도 되는 화면 응답인가 (순수): 같은 출처, 200, 리다이렉트 아님, HTML */
function isCacheablePage(res) {
  if (!res || res.type !== "basic" || res.status !== 200 || res.redirected) return false;
  const type = (res.headers.get("Content-Type") || "").toLowerCase();
  return type.startsWith("text/html");
}

/** 게시를 내렸거나 없어진 화면 → 저장본을 지운다 (순수) */
function isGone(res) {
  return Boolean(res) && (res.status === 404 || res.status === 410);
}

/** 화면 HTML의 세션 표시 (순수): "1" 로그인 · "0" 비로그인 · "local" 로컬 모드 · null 없음 */
function sessionMarkerOf(html) {
  const m = new RegExp(`${SESSION_ATTR}="(1|0|local)"`).exec(html);
  return m ? m[1] : null;
}

/** 세션이 있는 화면만 저장한다. 표시가 "0"이거나 없으면 세션이 끊긴 것 → 저장본을 지운다 (순수) */
function sessionAllowsStore(marker) {
  return marker === "1" || marker === "local";
}

/**
 * 최근 max개만 남길 때 지울 열쇠 (순수). keys는 오래된 것부터 (Cache.keys() 넣은 순서).
 * @param {string[]} keys
 * @param {number} max
 */
function keysToEvict(keys, max) {
  return keys.length > max ? keys.slice(0, keys.length - max) : [];
}

/**
 * 정적 파일 정리 (순수): 저장한 화면이 쓰는 파일(protectedPaths, 경로)은 남기고, 나머지 중 오래된 것부터 지운다.
 * @param {string[]} keys 전체 주소, 오래된 것부터
 * @param {Set<string>} protectedPaths
 * @param {number} max
 */
function staticKeysToEvict(keys, protectedPaths, max) {
  let over = keys.length - max;
  const out = [];
  for (const k of keys) {
    if (over <= 0) break;
    if (protectedPaths.has(new URL(k).pathname)) continue;
    out.push(k);
    over--;
  }
  return out;
}

/** 방금(FRESH_MS 안) 저장한 화면이면 다시 받지 않는다 (순수) */
function isFresh(stamp, now) {
  const t = Number(stamp);
  return Number.isFinite(t) && t > 0 && now - t >= 0 && now - t < FRESH_MS;
}

/** 저장한 지 7일이 지났거나 시각을 모르는 저장본은 쓰지 않는다 (순수) */
function isExpired(stamp, now) {
  const t = Number(stamp);
  if (!stamp || !Number.isFinite(t) || t <= 0) return true;
  return now - t > MAX_AGE_MS || t - now > FRESH_MS; // 미래 시각(시계 어긋남)도 버린다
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
 * 저장할 HTML에서 token 값을 지운다 (순수). 그림 서명 URL(sign·render·image)이 화면 HTML·RSC 데이터에 글자로 들어 있어서,
 * ?token= · &token= · &amp;token= · \u0026token= · URL 인코딩(%3Ftoken%3D) 어느 꼴이든 값만 redacted로 바꾼다.
 * 그림 파일 자체는 다른 출처라 처음부터 저장하지 않는다.
 */
function redactTokens(html) {
  return html.replace(/((?:[?&]|&amp;|\\u0026|%3F|%26)token(?:=|%3D))[A-Za-z0-9._~%-]+/gi, "$1redacted");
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

/** 지울 때마다 1씩 올린다. 받기 시작한 뒤 지워졌으면(로그아웃 등) 그 응답은 저장하지 않는다 */
let epoch = 0;

/** 저장한 화면(사용자 세션으로 그린 것)을 모두 지운다. 정적 파일은 누구에게나 같아서 둔다 */
async function clearPages() {
  epoch++;
  await Promise.all(Object.values(PAGE_CACHE).map((n) => caches.delete(n)));
}

/**
 * 받은 화면 응답을 반영한다: 404·410이면 그 저장본 삭제, 세션 표시가 없으면 전부 삭제, 아니면 저장(최근 3개).
 * @param {number} startEpoch 요청을 보내기 전의 epoch
 */
async function settlePage(kind, key, res, startEpoch) {
  const cache = await caches.open(PAGE_CACHE[kind]);
  if (isGone(res)) return void (await cache.delete(key));
  if (!isCacheablePage(res)) return;
  const raw = await res.text();
  if (!sessionAllowsStore(sessionMarkerOf(raw))) return clearPages();
  if (epoch !== startEpoch) return; // 받는 사이에 지웠다
  const body = redactTokens(raw);
  // 본문을 바꿨으니 길이·압축 헤더는 버리고 종류·저장 시각만 남긴다
  const headers = new Headers({ "Content-Type": res.headers.get("Content-Type") || "text/html; charset=utf-8" });
  headers.set(STAMP_HEADER, String(Date.now()));
  await cache.delete(key); // 다시 넣어 가장 최근으로
  if (epoch !== startEpoch) return;
  await cache.put(key, new Response(body, { status: 200, headers }));
  const keys = (await cache.keys()).map((r) => r.url);
  await Promise.all(keysToEvict(keys, MAX_PAGES).map((k) => cache.delete(k)));
  await precacheStatic(extractStaticAssets(body));
}

/** 7일 안의 저장본만 돌려준다. 오래된 것은 지운다 */
async function cachedPage(kind, key) {
  const cache = await caches.open(PAGE_CACHE[kind]);
  const hit = await cache.match(key);
  if (!hit) return null;
  if (isExpired(hit.headers.get(STAMP_HEADER), Date.now())) {
    await cache.delete(key);
    return null;
  }
  return hit;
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

/** 저장한 화면들이 쓰는 정적 파일 경로 */
async function protectedStatic() {
  const out = new Set();
  for (const name of Object.values(PAGE_CACHE)) {
    const cache = await caches.open(name);
    for (const req of await cache.keys()) {
      const res = await cache.match(req);
      if (res) for (const p of extractStaticAssets(await res.text())) out.add(p);
    }
  }
  return out;
}

async function trimStatic(cache) {
  const keys = (await cache.keys()).map((r) => r.url);
  if (keys.length <= MAX_STATIC) return;
  const evict = staticKeysToEvict(keys, await protectedStatic(), MAX_STATIC);
  await Promise.all(evict.map((k) => cache.delete(k)));
}

async function savedItems() {
  const items = [];
  for (const kind of /** @type {const} */ (["event", "sim"])) {
    const cache = await caches.open(PAGE_CACHE[kind]);
    for (const req of (await cache.keys()).reverse()) {
      const res = await cachedPage(kind, req.url);
      if (!res) continue;
      items.push({ href: new URL(req.url).pathname, title: extractTitle(await res.text()), kind });
    }
  }
  return items;
}

async function handlePage(event, kind) {
  const key = pageKey(event.request.url);
  const startEpoch = epoch;
  try {
    const res = await fetch(event.request);
    if (kind) event.waitUntil(settlePage(kind, key, res.clone(), startEpoch));
    return res;
  } catch (err) {
    if (kind) {
      const hit = await cachedPage(kind, key);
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
  const immutable = isImmutableStatic(new URL(event.request.url).pathname);
  const hit = await cache.match(event.request, { ignoreSearch: immutable });
  // 해시 파일은 바뀌지 않으니 저장본 그대로
  if (hit && immutable) return hit;
  const refresh = fetch(event.request).then(async (res) => {
    if (res.ok && res.type === "basic") {
      await cache.put(event.request, res.clone());
      await trimStatic(cache);
    }
    return res;
  });
  if (hit) {
    // 아이콘: 저장본을 먼저 주고 뒤에서 새로 받는다(stale-while-revalidate)
    event.waitUntil(refresh.catch(() => undefined));
    return hit;
  }
  return refresh;
}

/** 클라이언트 화면 이동(RSC)은 문서 요청이 아니라서, 화면이 "이 주소를 봤다"고 알려 주면 HTML을 받아 둔다 */
async function rememberVisit(path) {
  const target = visitTarget(path, self.location.origin);
  if (!target) return;
  const { kind, key } = target;
  const cache = await caches.open(PAGE_CACHE[kind]);
  const old = await cache.match(key);
  if (old && isFresh(old.headers.get(STAMP_HEADER), Date.now())) return;
  const startEpoch = epoch;
  try {
    const res = await fetch(key, { credentials: "same-origin", headers: { Accept: "text/html" } });
    await settlePage(kind, key, res, startEpoch);
  } catch {
    /* 오프라인이면 그만 */
  }
}

/** 메시지를 보낸 쪽이 이 워커의 창(같은 출처 클라이언트)인가 */
async function fromOwnClient(event) {
  const id = event.source && event.source.id;
  if (!id) return false;
  const client = await self.clients.get(id);
  return Boolean(client) && new URL(client.url).origin === self.location.origin;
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
    if (kind === "clear") {
      event.waitUntil(clearPages()); // 요청은 그대로 서버로
      return;
    }
    if (kind === "static") return event.respondWith(handleStatic(event));
    if (kind === "event" || kind === "sim") return event.respondWith(handlePage(event, kind));
    if (kind === "navigate") return event.respondWith(handlePage(event, null));
    // bypass: 손대지 않는다 (브라우저 기본 동작)
  });

  self.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object" || data.type !== "visit") return;
    event.waitUntil(fromOwnClient(event).then((ok) => (ok ? rememberVisit(data.path) : undefined)));
  });
}
