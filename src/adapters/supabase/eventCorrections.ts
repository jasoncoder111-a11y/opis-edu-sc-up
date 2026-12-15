/**
 * 학습자 사건 화면용 관리자 보정 값 (T6.2): 게시된 사건의 안전문화 결여 상향 여부.
 * 세션 없이 서버 전용 키로 읽어 캐시한다 — 쿠키를 읽지 않으니 사건 목록·상세·홈·도감이 정적 셸 그대로다(T8.3 LCP 유지).
 *   SUPABASE_SERVICE_ROLE_KEY  서버 전용 (07_실행계획 K2). 없으면 null → 저장소(index.csv) 값.
 * 읽는 것은 status='published' 행의 두 열(source_folder, safety_culture_upgrade)뿐이라 학습자 RLS(events_read)로 보이는 범위와 같다.
 * 관리자가 보정·상태 변경을 하면 서버 액션이 updateTag(LEARNER_EVENTS_TAG)로 캐시를 비운다.
 */
import { cacheTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import type { EventCorrection } from "@/domain/event";
import type { EventCorrectionSource } from "@/ports/contentRepo";
import { supabasePublicEnv } from "./env";

export const LEARNER_EVENTS_TAG = "learner-events";

/** events 행 → 보정 값. 폴더(앱 사건 id)가 없거나 모양이 다른 행은 버린다 */
export function toEventCorrections(rows: Record<string, unknown>[]): EventCorrection[] {
  return rows
    .filter((r) => typeof r.source_folder === "string" && r.source_folder !== "" && typeof r.safety_culture_upgrade === "boolean")
    .map((r) => ({ id: r.source_folder as string, safetyCultureUpgrade: r.safety_culture_upgrade as boolean }));
}

async function readPublishedCorrections(): Promise<EventCorrection[] | null> {
  "use cache";
  cacheTag(LEARNER_EVENTS_TAG);
  const pub = supabasePublicEnv();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!pub || !serviceKey) return null;
  try {
    const db = createClient(pub.url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db
      .from("events")
      .select("source_folder, safety_culture_upgrade")
      .eq("status", "published");
    return error ? null : toEventCorrections(data as Record<string, unknown>[]);
  } catch {
    return null;
  }
}

export const supabaseEventCorrections: EventCorrectionSource = {
  listPublishedCorrections: readPublishedCorrections,
};
