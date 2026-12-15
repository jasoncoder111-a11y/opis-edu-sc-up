"use server";
import { cookies, headers } from "next/headers";
import { createSupabaseServer } from "@/adapters/supabase/server";
import { describeAuthError } from "@/domain/authError";
import { parseEmail } from "@/domain/invite";
import { safeNextPath } from "@/domain/safeRedirect";
import type { LoginState } from "@/features/auth/LoginForm";

const NEXT_COOKIE = "opis_login_next";

/**
 * 로그인 링크 메일을 보낸다. 처음 로그인하는 사람은 이때 계정이 만들어지는데,
 * 초대받은 메일·허용 도메인 메일이 아니면 DB 가입 트리거(20261212000011)가 막는다.
 */
export async function sendLoginLink(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = parseEmail(form.get("email"));
  if (!email) return { status: "error", message: "메일 주소를 다시 확인해 주세요." };

  const supabase = await createSupabaseServer();
  if (!supabase) return { status: "error", message: "아직 서버가 연결되지 않았어요." };

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  const next = safeNextPath(String(form.get("next") ?? ""));
  // 허용 주소 목록과 정확히 맞도록 쿼리 없이 보낸다. 돌아갈 경로는 짧은 쿠키로 넘긴다.
  const redirectTo = `${proto}://${host}/auth/callback`;
  (await cookies()).set(NEXT_COOKIE, next, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 60 * 60 });

  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, emailRedirectTo: redirectTo },
  });
  // 가입이 막혔는지·계정이 있는지 알려주지 않는다 (초대·계정 존재 여부 노출 방지). 전송 한도 초과만 따로 안내.
  // 원인(초대 없음·가입 꺼짐·SMTP 오류 등)은 서버 로그로만 남긴다. 메일 주소는 남기지 않는다.
  if (error) console.error(`[login] 로그인 링크 전송 실패 ${describeAuthError(error)}`);
  if (error && error.status === 429) {
    return { status: "error", message: "잠시 뒤에 다시 시도해 주세요. 메일 전송 한도에 걸렸어요." };
  }
  return { status: "sent" };
}
