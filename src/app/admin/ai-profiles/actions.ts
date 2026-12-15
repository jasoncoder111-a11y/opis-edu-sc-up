"use server";
import { refresh } from "next/cache";
import { aiProfileAdmin } from "@/composition.server";
import { parseAiProfileInput, parseApiKey } from "@/domain/aiProfile";
import { parseUuid } from "@/domain/figureReview";
import type { AiProfileWriteResult } from "@/ports/aiProfiles";

export interface AiProfileFormState {
  status: "idle" | "done" | "error";
  message?: string;
}

const LOCAL = "관리자 기능은 서버(Supabase) 연결 후에 쓸 수 있어요.";

function failMessage(r: Extract<AiProfileWriteResult, { ok: false }>): string {
  switch (r.reason) {
    case "denied":
      return "관리자만 할 수 있어요. 다시 로그인해 주세요.";
    case "notFound":
      return "프로필을 찾지 못했어요. 화면을 새로고침해 주세요.";
    case "keyFailed":
      return "프로필은 저장했지만 API 키를 저장하지 못했어요. 키를 다시 넣어 주세요.";
    default:
      return "저장하지 못했어요. 잠시 뒤에 다시 시도해 주세요.";
  }
}

/** 추가·고치기. API 키는 쓰기 전용: 비워 두면 기존 키 그대로, 응답에 되돌려 보내지 않는다 */
export async function saveAiProfile(_prev: AiProfileFormState, form: FormData): Promise<AiProfileFormState> {
  if (!aiProfileAdmin) return { status: "error", message: LOCAL };
  const rawId = form.get("id");
  const id = rawId ? parseUuid(rawId) : null;
  if (rawId && !id) return { status: "error", message: "잘못된 요청이에요. 화면을 새로고침해 주세요." };
  const input = parseAiProfileInput({
    name: form.get("name"),
    providerType: form.get("providerType"),
    baseUrl: form.get("baseUrl"),
    model: form.get("model"),
    purposes: form.getAll("purpose"),
    priority: form.get("priority"),
    dailyLimit: form.get("dailyLimit"),
    enabled: form.get("enabled"),
  });
  if (!input.ok) return { status: "error", message: input.message };
  const key = parseApiKey(form.get("apiKey"));
  if (!key.ok) return { status: "error", message: key.message };
  const result = await aiProfileAdmin.save(id, input.value, key.value);
  if (!result.ok) return { status: "error", message: failMessage(result) };
  refresh();
  return { status: "done", message: id ? "저장했어요." : `'${input.value.name}' 프로필을 추가했어요.` };
}

/** 켜기·끄기 */
export async function setAiProfileEnabled(_prev: AiProfileFormState, form: FormData): Promise<AiProfileFormState> {
  if (!aiProfileAdmin) return { status: "error", message: LOCAL };
  const id = parseUuid(form.get("id"));
  const enabled = form.get("enabled");
  if (!id || (enabled !== "true" && enabled !== "false")) return { status: "error", message: "잘못된 요청이에요. 화면을 새로고침해 주세요." };
  const result = await aiProfileAdmin.setEnabled(id, enabled === "true");
  if (!result.ok) return { status: "error", message: failMessage(result) };
  refresh();
  return { status: "done", message: enabled === "true" ? "켰어요." : "껐어요." };
}
