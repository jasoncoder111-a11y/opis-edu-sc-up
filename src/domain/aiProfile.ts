/**
 * AI 프로필 (T6.4, 03_PRD F-AI-01~04, 04_TRD 2-2·8절). 순수 함수·타입만.
 * 키 값은 여기 타입에 없다: 화면은 "설정됨" 여부(hasKey)만 안다. 키는 Vault에만 있고 서버 라우트만 읽는다.
 */

export const AI_PURPOSES = ["generate", "evaluate", "rag", "embedding", "vision"] as const;
export type AiPurpose = (typeof AI_PURPOSES)[number];

export const PURPOSE_LABEL: Record<AiPurpose, string> = {
  generate: "사전 생성",
  evaluate: "평가",
  rag: "RAG 답변",
  embedding: "임베딩",
  vision: "비전",
};

export const PROVIDER_TYPES = ["external", "internal"] as const;
export type ProviderType = (typeof PROVIDER_TYPES)[number];

export const PROVIDER_LABEL: Record<ProviderType, string> = { external: "외부 API", internal: "사내망" };

/** 화면에 보이는 프로필 (키 값 없음) */
export interface AiProfile {
  id: string;
  name: string;
  providerType: ProviderType;
  baseUrl: string;
  model: string;
  purposes: AiPurpose[];
  /** 작을수록 먼저 시도 (같은 용도 안에서). 실패·한도 초과 시 다음 프로필이 대체 (04_TRD 8절) */
  priority: number;
  /** 하루 호출 한도. 없으면 null */
  dailyLimit: number | null;
  enabled: boolean;
  /** Vault에 키가 있는지만 */
  hasKey: boolean;
}

/** 저장할 값 (키 제외: 키는 따로, 쓰기 전용) */
export type AiProfileInput = Omit<AiProfile, "id" | "hasKey">;

export const DEFAULT_PRIORITY = 100;
const MAX_NAME = 60;
const MAX_MODEL = 200;
const MAX_URL = 300;
const MAX_KEY = 500;

export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** http(s) 주소만, 아이디·비밀번호·쿼리·조각 없이. 끝의 / 는 뗀다 */
export function parseBaseUrl(raw: unknown): string | null {
  const v = str(raw);
  if (!v || v.length > MAX_URL) return null;
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password || u.search || u.hash) return null;
  return v.replace(/\/+$/, "");
}

function parseInt0(raw: unknown, min: number, max: number): number | null | "bad" {
  const v = str(raw);
  if (v === "") return null;
  if (!/^\d+$/.test(v)) return "bad";
  const n = Number(v);
  return n >= min && n <= max ? n : "bad";
}

/** 폼 값 → 저장할 프로필. 사람이 읽을 오류 문구를 돌려준다 */
export function parseAiProfileInput(raw: {
  name: unknown;
  providerType: unknown;
  baseUrl: unknown;
  model: unknown;
  purposes: unknown[];
  priority: unknown;
  dailyLimit: unknown;
  enabled: unknown;
}): Parsed<AiProfileInput> {
  const name = str(raw.name);
  if (!name || name.length > MAX_NAME) return { ok: false, message: `이름을 1~${MAX_NAME}자로 적어 주세요.` };
  const providerType = PROVIDER_TYPES.find((t) => t === raw.providerType);
  if (!providerType) return { ok: false, message: "유형(외부 API·사내망)을 골라 주세요." };
  const baseUrl = parseBaseUrl(raw.baseUrl);
  if (!baseUrl) return { ok: false, message: "Base URL은 http(s)://로 시작하는 주소로 적어 주세요 (아이디·비밀번호·? 없이)." };
  const model = str(raw.model);
  if (!model || model.length > MAX_MODEL || /\s/.test(model)) return { ok: false, message: "모델명을 공백 없이 적어 주세요." };
  const purposes = AI_PURPOSES.filter((p) => raw.purposes.includes(p));
  if (purposes.length === 0) return { ok: false, message: "용도를 하나 이상 골라 주세요." };
  const priority = parseInt0(raw.priority, 0, 1000);
  if (priority === "bad") return { ok: false, message: "우선순위는 0~1000 사이 숫자로 적어 주세요." };
  const dailyLimit = parseInt0(raw.dailyLimit, 1, 1_000_000);
  if (dailyLimit === "bad") return { ok: false, message: "일일 한도는 1 이상 숫자로 적거나 비워 두세요." };
  return {
    ok: true,
    value: {
      name,
      providerType,
      baseUrl,
      model,
      purposes,
      priority: priority ?? DEFAULT_PRIORITY,
      dailyLimit,
      enabled: raw.enabled === "on" || raw.enabled === true,
    },
  };
}

/**
 * API 키 입력 (쓰기 전용). 비어 있으면 null = 기존 키 그대로(새 프로필이면 키 없음).
 * 공백이 든 값·너무 긴 값은 붙여넣기 실수로 보고 거절한다 (DB 함수도 같은 검사).
 */
export function parseApiKey(raw: unknown): Parsed<string | null> {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (v === "") return { ok: true, value: null };
  if (v.length > MAX_KEY || /\s/.test(v)) return { ok: false, message: "API 키에 공백이 있거나 너무 길어요. 다시 붙여 넣어 주세요." };
  return { ok: true, value: v };
}

/** 연결 테스트 요청 종류: 임베딩만 하는 프로필은 /embeddings, 그 밖은 /chat/completions */
export function connectionTestKind(purposes: readonly AiPurpose[]): "chat" | "embedding" {
  return purposes.length > 0 && purposes.every((p) => p === "embedding") ? "embedding" : "chat";
}

/** 목록 순서: 켜진 것 먼저, 우선순위 작은 것 먼저, 이름순 */
export function sortAiProfiles<T extends Pick<AiProfile, "enabled" | "priority" | "name">>(list: readonly T[]): T[] {
  return [...list].sort(
    (a, b) => Number(b.enabled) - Number(a.enabled) || a.priority - b.priority || a.name.localeCompare(b.name, "ko"),
  );
}

/** DB 행 → 화면용 (vault_secret_id는 있는지만 본다) */
export function toAiProfile(r: Record<string, unknown>): AiProfile {
  const purposes = Array.isArray(r.purpose) ? AI_PURPOSES.filter((p) => (r.purpose as unknown[]).includes(p)) : [];
  return {
    id: String(r.id),
    name: String(r.name ?? ""),
    providerType: r.provider_type === "internal" ? "internal" : "external",
    baseUrl: String(r.base_url ?? ""),
    model: String(r.model ?? ""),
    purposes,
    priority: typeof r.priority === "number" ? r.priority : DEFAULT_PRIORITY,
    dailyLimit: typeof r.daily_limit === "number" ? r.daily_limit : null,
    enabled: r.enabled !== false,
    hasKey: typeof r.vault_secret_id === "string" && r.vault_secret_id !== "",
  };
}

/** 저장할 값 → DB 열 */
export function toAiProfileRow(v: AiProfileInput) {
  return {
    name: v.name,
    provider_type: v.providerType,
    base_url: v.baseUrl,
    model: v.model,
    purpose: v.purposes,
    priority: v.priority,
    daily_limit: v.dailyLimit,
    enabled: v.enabled,
  };
}
