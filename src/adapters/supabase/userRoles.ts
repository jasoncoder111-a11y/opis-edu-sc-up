import type { InviteRole } from "@/domain/invite";
import type { UserRoleAdmin } from "@/ports/userRoles";
import { adminSessionWithUser } from "./adminSession";

/**
 * 가입한 사용자 목록은 profiles 표(RLS: 관리자는 전체), 역할 변경은 DB 함수 set_user_role
 * (security definer, 관리자만, 마지막 관리자 보호). 사용자 세션으로 읽고 쓴다.
 */
export const supabaseUserRoleAdmin: UserRoleAdmin = {
  async load() {
    const s = await adminSessionWithUser();
    if (!s) return null;
    const { data, error } = await s.supabase
      .from("profiles")
      .select("id, display_name, role, created_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error("사용자 목록을 불러오지 못했어요");
    return data.map((r) => ({
      id: r.id as string,
      displayName: (r.display_name as string | null) ?? null,
      role: r.role as InviteRole,
      createdAt: r.created_at as string,
      isMe: r.id === s.userId,
    }));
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
