/**
 * 하루 한 번 알림 보내기 (T5.7, 04_TRD 10절). 매시 한 번 GitHub Actions(push-notify.yml)가 부른다.
 * - 인증: `Authorization: Bearer <PUSH_CRON_SECRET>` (서버 전용, Vercel 환경변수 + Actions Secret에 같은 값)
 * - 시크릿이 없으면 404(꺼진 라우트), 틀리면 401.
 * - VAPID·서버 키가 없으면 200 `{ ready: false }` 만 돌려주고 아무것도 하지 않는다 ("준비 중").
 * - 하루 한 번은 DB claim_daily_push가 보장한다 (같은 시에 두 번 불려도 두 번째는 0건).
 * 응답·로그에는 숫자만 남긴다 (기기 주소·키 없음).
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { dailyPushDeps } from "@/composition.server";
import { runDailyPush } from "@/features/notifications/runDailyPush";

export const maxDuration = 60;

const digest = (s: string) => createHash("sha256").update(s).digest();

function authorized(request: Request, secret: string): boolean {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return token !== "" && timingSafeEqual(digest(token), digest(secret));
}

const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const secret = process.env.PUSH_CRON_SECRET?.trim();
  if (!secret) return new Response(null, { status: 404 });
  if (!authorized(request, secret)) return new Response(null, { status: 401 });
  const deps = await dailyPushDeps();
  if (!deps) return Response.json({ ready: false }, { headers: noStore });
  try {
    const report = await runDailyPush(deps, new Date());
    return Response.json({ ready: true, ...report }, { headers: noStore });
  } catch {
    return Response.json({ ready: true, error: "claim_failed" }, { status: 502, headers: noStore });
  }
}
