/**
 * `/api/rag` 요청 처리 (T4.1, 03_PRD F-RAG-01~04). 라우트는 얇게 두고 판단은 여기서 한다.
 * 로그인 확인 → 입력 검사 → 설정 확인 → 사건 id 확인 → 캐시 → 일일 한도 → runRag(대체 모델 포함) → 캐시 저장 → 화면용 응답.
 * eventId는 화면이 아는 앱 사건 id(폴더명, `/events/[id]`의 id)를 그대로 받는다. 서버에서 사용자 권한(RLS)으로 DB id로 바꾼다
 * (DB id(uuid)도 받는다). 없거나 볼 수 없는 사건이면 사건 우선 없이 답한다.
 * 출처에는 어느 사건의 보고서인지 함께 싣는다: 검색은 보고 있는 사건을 우선할 뿐 다른 사건을 막지 않는다.
 * 실패해도 예외·스택 대신 안내 문구를 돌려준다 (F-RAG-04). 한도·캐시는 T4.4 (04_TRD 7절):
 * - 같은 질문(같은 사건)의 저장된 답은 한도를 쓰지 않고 돌려준다. 근거를 못 찾은 답·키워드만으로 찾은 답은 저장하지 않는다
 *   (청크가 적재·임베딩되면 더 나은 답이 나올 수 있어서).
 * - 모델을 부르기 전에 한 번 쓴다(하루 20회, 서울 날짜). 답변이 실패해도 되돌리지 않는다.
 * 사용 기록(T6.5): log가 있으면 캐시를 찾을 때 적중·빗나감을 세고(캐시가 있을 때만), 모델 호출마다 한 줄 남긴다.
 * 저장은 라우트가 응답을 보낸 뒤 한다. 질문·답변·사용자는 기록에 들어가지 않는다.
 */
import { normalizeQuestion, RAG_DAILY_LIMIT, RAG_UNAVAILABLE_MESSAGE, sourceLabel, type RagCitation, type RagEventRef, type RagSentence } from "@/domain/rag";
import type { AiUsageLog } from "@/domain/aiCallLog";
import type { ErrorCode } from "@/domain/result";
import type { AuthReader } from "@/ports/auth";
import type { EventIdResolver } from "@/ports/chunkSearch";
import type { RagCache, RagQuota } from "@/ports/ragLimits";
import { runRag, type RagDeps } from "./runRag";

/** 답변이 인용한 출처 하나: 사건(DB id·폴더명·표시 이름) + 문서 + 쪽 */
export interface RagSourceRef extends RagEventRef {
  documentKind: RagCitation["documentKind"];
  page: number;
  /** 화면 표시용: "2025.09.19 · 월성2호기 · 조사보고서 7쪽" */
  label: string;
}

export type RagResponseBody =
  | {
      ok: true;
      sentences: RagSentence[];
      notFound: boolean;
      /** 답변이 인용한 사건·문서·쪽 (중복 없이, 처음 나온 순서) */
      sources: RagSourceRef[];
      keywordOnly: boolean;
      model: string | null;
      /** 저장된 답을 다시 보여 줬다 (한도를 쓰지 않음) */
      cached: boolean;
      /** 오늘 남은 질문 수 ("오늘 17회 남음"). 확인하지 못했으면 null */
      remaining: number | null;
    }
  | {
      ok: false;
      error: "unauthorized" | "bad_request" | "not_configured" | "daily_limit" | ErrorCode;
      message: string;
      remaining?: number;
    };

export interface RagRequestDeps {
  auth: AuthReader | null;
  /** 키·모델이 설정되지 않았으면 null */
  rag: RagDeps | null;
  /** 일일 한도. 없으면(로컬 모드) 답하지 않는다: 한도 없이 모델을 부르지 않는다 */
  quota: RagQuota | null;
  /** 답변 캐시. 없으면(서버 키 미설정) 캐시 없이 답한다 */
  cache: RagCache | null;
  /** 앱 사건 id(폴더명) → DB id. 없으면 폴더명으로 온 사건은 사건 우선 없이 답한다 */
  resolveEvent?: EventIdResolver | null;
  /** 이 요청의 사용 기록 (메모리). 없으면 세지 않는다 */
  log?: AiUsageLog;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 폴더명(YYYY-MM-DD_호기) 길이 상한. 넘으면 입력 오류 */
const MAX_EVENT_ID = 100;

const FAILURE_MESSAGE: Record<ErrorCode, string> = {
  rate_limit: "지금 질문이 많아 AI 조사관이 쉬고 있어요. 잠시 후 다시 물어봐 주세요. 학습은 그대로 이어서 할 수 있어요.",
  timeout: RAG_UNAVAILABLE_MESSAGE,
  unavailable: RAG_UNAVAILABLE_MESSAGE,
  bad_output: "보고서 근거로 확인할 수 있는 답을 만들지 못했어요. 질문을 조금 바꿔 다시 물어봐 주세요.",
};

export const RAG_DAILY_LIMIT_MESSAGE =
  `오늘 AI 조사관 질문 ${RAG_DAILY_LIMIT}회를 모두 쓰셨어요. 내일 다시 물어봐 주세요. 학습은 그대로 이어서 할 수 있어요.`;

type Reply = { status: number; body: RagResponseBody };

const fail = (
  status: number,
  error: Extract<RagResponseBody, { ok: false }>["error"],
  message: string,
  remaining?: number,
): Reply => ({
  status,
  body: remaining === undefined ? { ok: false, error, message } : { ok: false, error, message, remaining },
});

/** 요청 본문을 검사한다. 질문은 필수, eventId는 앱 사건 id(폴더명)나 사건 DB id(uuid)이거나 없음 */
export function parseRagBody(body: unknown): { question: string; eventId: string | null } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (typeof b.question !== "string") return null;
  const question = normalizeQuestion(b.question);
  if (question === null) return null;
  if (b.eventId === undefined || b.eventId === null || b.eventId === "") return { question, eventId: null };
  if (typeof b.eventId !== "string") return null;
  const eventId = b.eventId.trim();
  if (eventId === "" || eventId.length > MAX_EVENT_ID) return null;
  return { question, eventId };
}

export function citedSources(sentences: RagSentence[]): RagSourceRef[] {
  const seen = new Set<string>();
  const out: RagSourceRef[] = [];
  for (const s of sentences) {
    for (const c of s.citations) {
      const key = `${c.eventId}:${c.documentKind}:${c.page}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        eventId: c.eventId,
        eventFolder: c.eventFolder,
        eventLabel: c.eventLabel,
        documentKind: c.documentKind,
        page: c.page,
        label: sourceLabel(c),
      });
    }
  }
  return out;
}

export async function handleRagRequest(deps: RagRequestDeps, body: unknown): Promise<Reply> {
  const user = deps.auth ? await deps.auth.currentUser() : null;
  if (!user) return fail(401, "unauthorized", "로그인하면 AI 조사관에게 물어볼 수 있어요.");

  const parsed = parseRagBody(body);
  if (!parsed) return fail(400, "bad_request", "질문을 입력해 주세요.");

  if (!deps.rag || !deps.quota) {
    return fail(503, "not_configured", "AI 조사관이 아직 준비되지 않았어요. 학습은 그대로 이어서 할 수 있어요.");
  }

  try {
    // 캐시 키·검색은 사건 DB id를 쓴다. 폴더명은 사용자 권한으로 바꾸고, 못 찾으면 사건 없이 진행한다
    const raw = parsed.eventId;
    const eventId = raw === null || UUID.test(raw) ? raw : deps.resolveEvent ? await deps.resolveEvent(raw) : null;
    const input = { question: parsed.question, eventId };

    const hit = deps.cache ? await deps.cache.get(input) : null;
    if (deps.cache && deps.log) {
      if (hit) deps.log.cacheHits++;
      else deps.log.cacheMisses++;
    }
    if (hit) {
      const left = await deps.quota.remaining();
      return {
        status: 200,
        body: {
          ok: true,
          sentences: hit,
          notFound: false,
          sources: citedSources(hit),
          keywordOnly: false,
          model: null,
          cached: true,
          remaining: left.ok ? left.value : null,
        },
      };
    }

    const used = await deps.quota.use();
    if (!used.ok) return fail(503, "unavailable", RAG_UNAVAILABLE_MESSAGE);
    if (!used.value.allowed) return fail(429, "daily_limit", RAG_DAILY_LIMIT_MESSAGE, 0);
    const { remaining } = used.value;

    const r = await runRag(deps.rag, input, deps.log);
    if (!r.ok) return fail(503, r.code, FAILURE_MESSAGE[r.code], remaining);
    const { answer, keywordOnly, model } = r.value;
    if (deps.cache && !answer.notFound && !keywordOnly) {
      await deps.cache.put(input, { userId: user.id, sentences: answer.sentences });
    }
    return {
      status: 200,
      body: {
        ok: true,
        sentences: answer.sentences,
        notFound: answer.notFound,
        sources: citedSources(answer.sentences),
        keywordOnly,
        model,
        cached: false,
        remaining,
      },
    };
  } catch {
    // 어댑터가 예상 밖으로 throw해도 스택·키를 내보내지 않는다
    return fail(503, "unavailable", RAG_UNAVAILABLE_MESSAGE);
  }
}
