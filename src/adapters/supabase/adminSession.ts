import { createSupabaseServer } from "./server";

/**
 * 로그인 세션 클라이언트와 관리자 여부(프로필 역할 기준). 관리자가 아니면 null.
 * 서버 액션·서버 컴포넌트에서 쓰는 1차 검사이고, DB RLS가 한 번 더 막는다.
 * (초대 관리 어댑터 invites.ts의 같은 검사와 동일한 규칙)
 */
export async function adminSession() {
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (!sub) return null;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", sub).maybeSingle();
  return profile?.role === "admin" ? supabase : null;
}
