/**
 * AI 프로필 관리 (T6.4, 마이그레이션 004·005·024).
 *   목록·저장·끄기: 관리자 세션으로 ai_profiles 표 (RLS: 관리자만). vault_secret_id는 열 권한으로 못 쓴다.
 *   키 넣기: DB 함수 set_ai_profile_key (관리자만, 돌려주는 값 없음) → Vault.
 *   연결 테스트: 관리자 세션을 먼저 확인한 뒤, 서버 전용 키 SUPABASE_SERVICE_ROLE_KEY로 ai_profile_key(service_role만)를 불러
 *     키를 받아 제공자에 짧은 요청 하나를 보낸다. 키는 이 함수 밖으로 나가지 않는다(결과·오류·기록에 없음).
 */
import { createClient } from "@supabase/supabase-js";
import { connectionTestKind, toAiProfile, toAiProfileRow } from "@/domain/aiProfile";
import type { AiProfileAdmin } from "@/ports/aiProfiles";
import { testAiConnection } from "@/adapters/llm/connectionTest";
import { adminSession } from "./adminSession";
import { supabasePublicEnv } from "./env";

const COLUMNS = "id, name, provider_type, base_url, model, purpose, priority, daily_limit, enabled, vault_secret_id";

/** 키 읽기 전용 서버 클라이언트. 서버 키가 없으면 null */
function serviceClient(env: Record<string, string | undefined> = process.env) {
  const pub = supabasePublicEnv();
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!pub || !serviceKey) return null;
  return createClient(pub.url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const supabaseAiProfileAdmin: AiProfileAdmin = {
  async load() {
    const db = await adminSession();
    if (!db) return null;
    const { data, error } = await db.from("ai_profiles").select(COLUMNS);
    if (error) throw new Error("AI 프로필을 불러오지 못했어요");
    return data.map(toAiProfile);
  },

  async save(id, input, apiKey) {
    const db = await adminSession();
    if (!db) return { ok: false, reason: "denied" };
    const row = toAiProfileRow(input);
    const saved = id
      ? await db.from("ai_profiles").update(row).eq("id", id).select("id").maybeSingle()
      : await db.from("ai_profiles").insert(row).select("id").single();
    if (saved.error) return { ok: false, reason: saved.error.code === "42501" ? "denied" : "failed" };
    if (!saved.data) return { ok: false, reason: "notFound" };
    const profileId = saved.data.id as string;
    if (apiKey) {
      const { error } = await db.rpc("set_ai_profile_key", { p_profile_id: profileId, p_key: apiKey });
      if (error) return { ok: false, reason: error.code === "42501" ? "denied" : "keyFailed" };
    }
    return { ok: true, id: profileId };
  },

  async setEnabled(id, enabled) {
    const db = await adminSession();
    if (!db) return { ok: false, reason: "denied" };
    const { data, error } = await db.from("ai_profiles").update({ enabled }).eq("id", id).select("id").maybeSingle();
    if (error) return { ok: false, reason: "failed" };
    return data ? { ok: true, id } : { ok: false, reason: "notFound" };
  },

  async testConnection(id) {
    const db = await adminSession();
    if (!db) return { ok: false, latencyMs: null, code: "denied", message: "관리자만 할 수 있어요" };
    const { data, error } = await db.from("ai_profiles").select(COLUMNS).eq("id", id).maybeSingle();
    if (error || !data) return { ok: false, latencyMs: null, code: "not_found", message: "프로필을 찾지 못했어요" };
    const profile = toAiProfile(data);

    let apiKey: string | null = null;
    if (profile.hasKey) {
      const service = serviceClient();
      if (!service) {
        return { ok: false, latencyMs: null, code: "no_server_key", message: "서버 키가 없어 저장된 API 키를 읽지 못했어요" };
      }
      const key = await service.rpc("ai_profile_key", { p_profile_id: profile.id });
      if (key.error) return { ok: false, latencyMs: null, code: "unavailable", message: "저장된 API 키를 읽지 못했어요" };
      apiKey = typeof key.data === "string" && key.data ? key.data : null;
    }

    const r = await testAiConnection({
      baseUrl: profile.baseUrl,
      apiKey,
      model: profile.model,
      kind: connectionTestKind(profile.purposes),
    });
    if (r.ok) return { ok: true, latencyMs: r.value.latencyMs, model: profile.model };
    return { ok: false, latencyMs: null, code: r.code, message: r.message };
  },
};
