"use server";
import { cookies, headers } from "next/headers";
import { createSupabaseServer } from "@/adapters/supabase/server";
import { safeNextPath } from "@/domain/safeRedirect";

export interface LoginState {
  status: "idle" | "sent" | "error";
  message?: string;
}

const NEXT_COOKIE = "opis_login_next";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 로그인 링크 메일을 보낸다. 관리자 초대로 이미 등록된 사람만 받는다 (새 계정은 만들지 않음). */
export async function sendLoginLink(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { status: "error", message: "메일 주소를 다시 확인해 주세요." };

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
    options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
  });
  // 등록되지 않은 메일인지 알려주지 않는다 (계정 존재 여부 노출 방지). 전송 한도 초과만 따로 안내.
  if (error && error.status === 429) {
    return { status: "error", message: "잠시 뒤에 다시 시도해 주세요. 메일 전송 한도에 걸렸어요." };
  }
  return { status: "sent" };
}
