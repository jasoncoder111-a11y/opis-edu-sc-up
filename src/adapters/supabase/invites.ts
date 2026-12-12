import type { InviteRole } from "@/domain/invite";
import type { InviteAdmin, InviteWriteResult } from "@/ports/invites";
import { createSupabaseServer } from "./server";

/** 로그인 세션 클라이언트와 관리자 여부. 관리자가 아니면 null */
async function adminSession() {
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (!sub) return null;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", sub).maybeSingle();
  return profile?.role === "admin" ? supabase : null;
}

function writeResult(error: { code?: string } | null): InviteWriteResult {
  if (!error) return { ok: true };
  if (error.code === "23505") return { ok: false, reason: "duplicate" };
  if (error.code === "42501") return { ok: false, reason: "denied" };
  return { ok: false, reason: "failed" };
}

/** invitations·allowed_email_domains 표 (RLS: 관리자만). 사용자 세션으로 읽고 쓴다. */
export const supabaseInviteAdmin: InviteAdmin = {
  async isAdmin() {
    return (await adminSession()) !== null;
  },
  async load() {
    const supabase = await adminSession();
    if (!supabase) return null;
    const [inv, dom] = await Promise.all([
      supabase.from("invitations").select("email, role, created_at, accepted_at").order("created_at", { ascending: false }),
      supabase.from("allowed_email_domains").select("domain, created_at").order("domain", { ascending: true }),
    ]);
    if (inv.error || dom.error) throw new Error("초대 목록을 불러오지 못했어요");
    return {
      invitations: inv.data.map((r) => ({
        email: r.email as string,
        role: r.role as InviteRole,
        createdAt: r.created_at as string,
        acceptedAt: (r.accepted_at as string | null) ?? null,
      })),
      domains: dom.data.map((r) => ({ domain: r.domain as string, createdAt: r.created_at as string })),
    };
  },
  async addInvitation(email, role) {
    const supabase = await adminSession();
    if (!supabase) return { ok: false, reason: "denied" };
    const { error } = await supabase.from("invitations").insert({ email, role });
    return writeResult(error);
  },
  async deletePendingInvitation(email) {
    const supabase = await adminSession();
    if (!supabase) return { ok: false, reason: "denied" };
    const { error } = await supabase.from("invitations").delete().eq("email", email).is("accepted_at", null);
    return writeResult(error);
  },
  async addDomain(domain) {
    const supabase = await adminSession();
    if (!supabase) return { ok: false, reason: "denied" };
    const { error } = await supabase.from("allowed_email_domains").insert({ domain });
    return writeResult(error);
  },
  async removeDomain(domain) {
    const supabase = await adminSession();
    if (!supabase) return { ok: false, reason: "denied" };
    const { error } = await supabase.from("allowed_email_domains").delete().eq("domain", domain);
    return writeResult(error);
  },
};
