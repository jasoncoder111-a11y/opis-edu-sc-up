import type { InviteRole } from "@/domain/invite";
import type { RegisteredUser, UserRoleAdmin } from "@/ports/userRoles";
import { adminSessionWithUser } from "./adminSession";

const LOAD_FAILED = "사용자 목록을 불러오지 못했어요";

/** DB 행(admin_list_users 또는 profiles) → 화면용 사용자. 이메일이 없는 행은 null */
export function toRegisteredUsers(rows: Record<string, unknown>[], myId: string): RegisteredUser[] {
  return rows.map((r) => ({
    id: r.id as string,
    email: typeof r.email === "string" && r.email ? r.email : null,
    displayName: (r.display_name as string | null) ?? null,
    role: r.role as InviteRole,
    createdAt: r.created_at as string,
    isMe: r.id === myId,
  }));
}

/**
 * 가입한 사용자 목록은 DB 함수 admin_list_users(security definer, 관리자만, 이메일 포함 다섯 열, 018),
 * 역할 변경은 DB 함수 set_user_role(security definer, 관리자만, 마지막 관리자 보호, 016).
 * 사용자 세션으로 읽고 쓴다 (서비스 롤 키 없음). 이메일은 개인정보라 기록(log)에 남기지 않는다.
 */
export const supabaseUserRoleAdmin: UserRoleAdmin = {
  async load() {
    const s = await adminSessionWithUser();
    if (!s) return null;
    const listed = await s.supabase.rpc("admin_list_users");
    if (!listed.error) return toRegisteredUsers(listed.data ?? [], s.userId);
    // 그 사이 관리자에서 내려간 경우
    if (listed.error.code === "42501") return null;
    // 018이 아직 적용되지 않은 DB(PGRST202: 함수 없음)에서는 이메일 없이 profiles 표(RLS: 관리자는 전체)로 읽는다
    if (listed.error.code !== "PGRST202") throw new Error(LOAD_FAILED);
    const { data, error } = await s.supabase
      .from("profiles")
      .select("id, display_name, role, created_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(LOAD_FAILED);
    return toRegisteredUsers(data, s.userId);
  },
  async setRole(userId, role) {
    const s = await adminSessionWithUser();
    if (!s) return { ok: false, reason: "denied" };
    const { error } = await s.supabase.rpc("set_user_role", { p_user_id: userId, p_role: role });
    if (!error) return { ok: true };
    if (error.code === "42501") return { ok: false, reason: "denied" };
    if (error.code === "55000") return { ok: false, reason: "lastAdmin" };
    if (error.code === "P0002") return { ok: false, reason: "notFound" };
    return { ok: false, reason: "failed" };
  },
};
