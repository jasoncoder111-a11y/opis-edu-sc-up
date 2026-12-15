import { createSupabaseServer } from "./server";

async function sessionWithRole() {
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (!sub) return null;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", sub).maybeSingle();
  return { supabase, userId: sub as string, role: (profile?.role as string | undefined) ?? "learner" };
}

/**
 * 로그인 세션 클라이언트와 관리자 여부(프로필 역할 기준). 관리자가 아니면 null.
 * 서버 액션·서버 컴포넌트에서 쓰는 1차 검사이고, DB RLS가 한 번 더 막는다.
 * (초대 관리 어댑터 invites.ts의 같은 검사와 동일한 규칙)
 */
export async function adminSession() {
  const s = await sessionWithRole();
  return s?.role === "admin" ? s.supabase : null;
}

/** adminSession과 같은 검사에 로그인한 사용자 id를 함께 (본인 표시용) */
export async function adminSessionWithUser() {
  const s = await sessionWithRole();
  return s?.role === "admin" ? s : null;
}

/** 스태프(검수자 reviewer·관리자 admin) 세션. DB is_staff()와 같은 규칙. 아니면 null. */
export async function staffSession() {
  const s = await sessionWithRole();
  return s && (s.role === "admin" || s.role === "reviewer") ? s : null;
}
