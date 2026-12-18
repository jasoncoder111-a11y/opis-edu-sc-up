/**
 * RAG 실시간 호출 설정 (04_TRD 7절). 서버에서만 읽는다: 키는 클라이언트 번들에 들어가면 안 된다.
 * AI 프로필 화면·Vault(T6.4)는 관리 목록까지라, RAG는 DB 프로필 라우팅(후속) 전까지 환경변수로 받는다. 키·답변 모델이 없으면 null → 라우트가 503 안내.
 *   OPENROUTER_API_KEY  OpenRouter 키 (파이프라인과 같은 이름)
 *   RAG_MODEL           답변 모델 ID (예: OpenRouter ':free' 모델)
 *   RAG_FALLBACK_MODEL  선택. 대체 답변 모델 ID — 답변 모델이 실패하면 한 번 더 시도한다 (T4.4 대체 프로필)
 * 임베딩 모델은 저장된 청크와 같은 벡터 공간이어야 하므로 고정한다 (04_TRD 7절 채택 모델).
 */
export const RAG_EMBEDDING_MODEL = "nvidia/nemotron-3.5-embed-1b:free";

export interface RagAiEnv {
  apiKey: string;
  model: string;
  /** 대체 답변 모델. 없거나 답변 모델과 같으면 null */
  fallbackModel: string | null;
  embeddingModel: string;
}

export function ragAiEnv(env: Record<string, string | undefined> = process.env): RagAiEnv | null {
  const apiKey = env.OPENROUTER_API_KEY?.trim();
  const model = env.RAG_MODEL?.trim();
  if (!apiKey || !model) return null;
  const fallback = env.RAG_FALLBACK_MODEL?.trim();
  return { apiKey, model, fallbackModel: fallback && fallback !== model ? fallback : null, embeddingModel: RAG_EMBEDDING_MODEL };
}

/**
 * 관리자 AI 사용량 화면(T6.5)에 보일 설정 요약. 모델 ID와 "설정됨/미설정"만 돌려준다 — 키 값은 담지 않는다.
 *   SUPABASE_SERVICE_ROLE_KEY  없으면 RAG 답변 캐시를 쓰지 않는다 (04_TRD 7절)
 */
export interface RagAiSettings {
  apiKeySet: boolean;
  model: string | null;
  fallbackModel: string | null;
  embeddingModel: string;
  cacheKeySet: boolean;
}

export function ragAiSettings(env: Record<string, string | undefined> = process.env): RagAiSettings {
  const model = env.RAG_MODEL?.trim() || null;
  const fallback = env.RAG_FALLBACK_MODEL?.trim() || null;
  return {
    apiKeySet: Boolean(env.OPENROUTER_API_KEY?.trim()),
    model,
    fallbackModel: fallback && fallback !== model ? fallback : null,
    embeddingModel: RAG_EMBEDDING_MODEL,
    cacheKeySet: Boolean(env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
  };
}
