import { normalizeProgress, type Progress } from "@/domain/progress";
import type { ProgressStore } from "@/ports/progressStore";
import { createSupabaseServer } from "./server";

async function session() {
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  return sub ? { supabase, userId: sub } : null;
}

/** learner_progress 표에 사용자별 진도 스냅샷 1행을 읽고 쓴다 (RLS: 본인 행만). */
export const supabaseProgressStore: ProgressStore = {
  async load() {
    const s = await session();
    if (!s) return { signedIn: false };
    const { data, error } = await s.supabase
      .from("learner_progress")
      .select("data")
      .eq("user_id", s.userId)
      .maybeSingle();
    if (error) throw new Error("진도를 불러오지 못했어요");
    return { signedIn: true, progress: data ? normalizeProgress(data.data) : null };
  },
  async save(p: Progress) {
    const s = await session();
    if (!s) return false;
    const clean = normalizeProgress(p);
    const { error } = await s.supabase
      .from("learner_progress")
      .upsert({ user_id: s.userId, data: clean, updated_at: new Date().toISOString() });
    if (error) return false;
    if (clean.jobMode) {
      await s.supabase.from("profiles").update({ job_mode: clean.jobMode }).eq("id", s.userId);
    }
    return true;
  },
};
