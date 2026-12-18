/**
 * 하루 한 번 알림 저장소 (T5.7, 마이그레이션 20261212000033).
 * - 설정 화면: 사용자 세션(RLS). 켜기는 save_push_subscription(), 끄기·시각은 본인 행 직접 수정.
 * - 보내기: 서버 전용 키 SUPABASE_SERVICE_ROLE_KEY로 claim_daily_push()·만료 구독 삭제 (서비스 롤만 가능).
 */
import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { DEFAULT_NOTIFY_HOUR, parseNotifyHour } from "@/domain/notification";
import type { JobMode } from "@/domain/scenario";
import type { DailyPushDeps, DuePush, NotificationSettingsStore } from "@/ports/notifications";
import { supabasePublicEnv } from "./env";
import { createSupabaseServer } from "./server";

async function session() {
  await connection();
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  return sub ? { supabase, userId: sub } : null;
}

export const supabaseNotificationSettings: NotificationSettingsStore = {
  async load() {
    const s = await session();
    if (!s) return null;
    const { data, error } = await s.supabase
      .from("notification_settings")
      .select("enabled, send_hour")
      .eq("user_id", s.userId)
      .maybeSingle();
    if (error) return null;
    return { enabled: data?.enabled === true, hour: parseNotifyHour(data?.send_hour) ?? DEFAULT_NOTIFY_HOUR };
  },
  async enable(sub, hour) {
    const s = await session();
    if (!s) return false;
    const { error } = await s.supabase.rpc("save_push_subscription", {
      p_endpoint: sub.endpoint,
      p_p256dh: sub.p256dh,
      p_auth: sub.auth,
      p_hour: hour,
    });
    return !error;
  },
  async disable(endpoint) {
    const s = await session();
    if (!s) return false;
    const { error } = await s.supabase
      .from("notification_settings")
      .update({ enabled: false, updated_at: new Date().toISOString() })
      .eq("user_id", s.userId);
    if (error) return false;
    if (endpoint) await s.supabase.from("push_subscriptions").delete().eq("endpoint", endpoint).eq("user_id", s.userId);
    return true;
  },
  async setHour(hour) {
    const s = await session();
    if (!s) return false;
    const { data, error } = await s.supabase
      .from("notification_settings")
      .update({ send_hour: hour, updated_at: new Date().toISOString() })
      .eq("user_id", s.userId)
      .select("user_id");
    return !error && (data?.length ?? 0) > 0;
  },
  async forgetDevice(endpoint) {
    const s = await session();
    if (!s) return false;
    const { error } = await s.supabase.from("push_subscriptions").delete().eq("endpoint", endpoint).eq("user_id", s.userId);
    return !error;
  },
};

const JOB_MODES: readonly string[] = ["operator", "maintenance", "other"] satisfies JobMode[];

/** 보내기용 DB 접근 (서비스 롤). 키가 없으면 null → 라우트는 아무것도 하지 않는다 */
export function supabaseDailyPushDb(
  env: Record<string, string | undefined> = process.env,
): Pick<DailyPushDeps, "claim" | "remove"> | null {
  const pub = supabasePublicEnv();
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!pub || !serviceKey) return null;
  const db = createClient(pub.url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    async claim(day, hour, limit) {
      const { data, error } = await db.rpc("claim_daily_push", { p_day: day, p_hour: hour, p_limit: limit });
      if (error) throw new Error("받을 사람을 불러오지 못했어요");
      return ((data as Record<string, unknown>[] | null) ?? []).map(
        (r): DuePush => ({
          endpoint: String(r.endpoint ?? ""),
          p256dh: String(r.p256dh ?? ""),
          auth: String(r.auth ?? ""),
          jobMode: JOB_MODES.includes(r.job_mode as string) ? (r.job_mode as JobMode) : null,
        }),
      );
    },
    async remove(endpoint) {
      await db.from("push_subscriptions").delete().eq("endpoint", endpoint);
    },
  };
}
