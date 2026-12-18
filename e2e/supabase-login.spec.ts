// T8.1: 매직링크 로그인 → 시뮬레이션 완료 → 노트를 로컬 Supabase 스택에서 끝까지 확인한다.
// CI 잡 e2e-supabase에서만 돈다 (E2E_SUPABASE=1, playwright.config.ts). 운영 Supabase에는 접속하지 않는다.
// 준비(CI가 함): `supabase start`(supabase/config.toml), 시험 메일 초대 1행, 로컬 스택 주소·기본 키로 빌드.
// 메일은 로컬 메일 수신함(Mailpit, 옛 CLI는 Inbucket)에서 읽는다. 키·비밀번호는 쓰지 않는다.
import { expect, test } from "@playwright/test";

const EMAIL = process.env.E2E_LOGIN_EMAIL ?? "e2e-learner@example.com";
const MAIL_URL = (process.env.E2E_MAIL_URL ?? "http://127.0.0.1:28324").replace(/\/$/, "");
const SIM = "/sim/wolseong2-2025-maintenance-sample";
const PICKS = ["덮개 볼트를 풀기 시작한다", "작업을 멈추고 보고한 뒤", "해빙까지 감시할 담당", "수위 감소를 근거로"];

/** 메일 본문(HTML)에서 Supabase 인증 링크를 꺼낸다 */
function verifyLink(html: string): string | null {
  const href = /href="([^"]*\/auth\/v1\/verify[^"]*)"/.exec(html)?.[1];
  return href ? href.replaceAll("&amp;", "&") : null;
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url);
  return res.ok ? res.json() : null;
}

/** 시험 주소로 온 가장 최근 로그인 메일의 링크. 아직 없으면 null */
async function latestLoginLink(): Promise<string | null> {
  // Mailpit (Supabase CLI 기본 메일 수신함): 최신 메일이 먼저 온다
  const list = (await getJson(`${MAIL_URL}/api/v1/messages`).catch(() => null)) as {
    messages?: { ID: string; To?: { Address: string }[] }[];
  } | null;
  if (list?.messages) {
    const hit = list.messages.find((m) => m.To?.some((t) => t.Address.toLowerCase() === EMAIL));
    if (!hit) return null;
    const msg = (await getJson(`${MAIL_URL}/api/v1/message/${hit.ID}`)) as { HTML?: string } | null;
    return msg?.HTML ? verifyLink(msg.HTML) : null;
  }
  // Inbucket (옛 CLI): 메일함 이름은 주소의 @ 앞부분
  const box = EMAIL.split("@")[0];
  const items = (await getJson(`${MAIL_URL}/api/v1/mailbox/${box}`).catch(() => null)) as { id: string }[] | null;
  const last = items?.at(-1);
  if (!last) return null;
  const msg = (await getJson(`${MAIL_URL}/api/v1/mailbox/${box}/${last.id}`)) as { body?: { html?: string } } | null;
  return msg?.body?.html ? verifyLink(msg.body.html) : null;
}

test("초대받은 메일로 매직링크 로그인 → 시뮬레이션 완료 → 노트가 서버에 남는다", async ({ page }) => {
  test.setTimeout(90_000);

  // 1) 로그인 링크 요청 (초대받은 메일)
  await page.goto("/login?next=/me");
  await expect(page.getByRole("heading", { level: 1, name: "로그인" })).toBeVisible();
  // 다시 보내면 메일 전송 한도에 걸릴 수 있어 한 번만 누른다 (서버 액션 폼은 하이드레이션 전에도 전송된다)
  await page.getByRole("textbox", { name: "개인 메일" }).fill(EMAIL);
  await page.getByRole("button", { name: "로그인 링크 받기" }).tap();
  await expect(page.getByText("로그인 링크가 곧 도착해요")).toBeVisible({ timeout: 15_000 });

  // 2) 로컬 메일 수신함에서 링크를 꺼내 연다 → /auth/callback → next(/me)
  let link: string | null = null;
  await expect
    .poll(async () => (link = await latestLoginLink()), { timeout: 30_000, message: "로그인 메일이 오지 않음" })
    .not.toBeNull();
  await page.goto(link!);
  await expect(page).toHaveURL(/\/me$/);
  await expect(page.getByText(EMAIL)).toBeVisible();
  await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible();

  // 3) 예시 시뮬레이션 끝까지 (로그인 상태: 진도는 서버 learner_progress에 저장)
  await page.goto(SIM);
  await page.getByRole("button", { name: "시작하기" }).tap();
  for (const [i, label] of PICKS.entries()) {
    await expect(page.getByLabel(`진행 ${i + 1} / ${PICKS.length}`)).toBeVisible();
    await page.getByRole("button", { name: new RegExp(label) }).tap();
    await expect(page.getByText("실제로는…")).toBeVisible();
    await page.getByRole("button", { name: /^(다음 →|결과 보기)$/ }).tap();
  }
  await expect(page.getByText("4개 장면 중 3개를 짚었어요")).toBeVisible();
  await expect(page.getByText("+110 XP")).toBeVisible();

  // 4) 노트
  await page.getByRole("link", { name: "노트 보기" }).tap();
  await expect(page).toHaveURL(/\/me$/);
  const xpCard = page.locator("div", { has: page.getByText("XP", { exact: true }) }).last();
  await expect(xpCard).toContainText("110");
  await expect(page.getByText(/18:10/)).toBeVisible(); // 놓친 장면 노트

  // 5) 브라우저 저장소를 비워도 서버 기록으로 다시 보인다 (저장은 비동기라 반영될 때까지 다시 읽는다)
  await expect(async () => {
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(xpCard).toContainText("110", { timeout: 3000 });
    await expect(page.getByText(/18:10/)).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 20_000 });
});
