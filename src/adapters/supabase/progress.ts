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
    // profiles 사본(job_mode·plant_focus_*). 진도 저장은 이미 끝났으므로 사본 실패로 저장을 실패 처리하지 않는다
    const focus = {
      plant_focus_kind: clean.plantFocus?.kind ?? null,
      plant_focus_key: clean.plantFocus?.key ?? null,
    };
    const job = clean.jobMode ? { job_mode: clean.jobMode } : {};
    const copy = await s.supabase.from("profiles").update({ ...job, ...focus }).eq("id", s.userId);
    if (copy.error) {
      // 마이그레이션 025 적용 전이면 plant_focus_* 열이 없다 → 기록을 남기고 job_mode만 쓴다 (선택은 진도에 저장돼 동작은 그대로)
      console.error(`[progress] profiles 노형·발전소 사본 저장 실패 code=${copy.error.code} ${copy.error.message}`);
      if (clean.jobMode) await s.supabase.from("profiles").update(job).eq("id", s.userId);
    }
    return true;
  },
};
