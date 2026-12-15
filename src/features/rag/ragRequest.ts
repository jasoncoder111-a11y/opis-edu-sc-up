/**
 * `/api/rag` 요청 처리 (T4.1, 03_PRD F-RAG-01~04). 라우트는 얇게 두고 판단은 여기서 한다.
 * 로그인 확인 → 입력 검사 → 설정 확인 → runRag → 화면용 응답. 실패해도 예외·스택 대신 안내 문구를 돌려준다 (F-RAG-04).
 * 일일 한도·rag_cache·대체 프로필은 T4.4에서 붙인다.
 */
import { citationLabel, normalizeQuestion, type RagCitation, type RagSentence } from "@/domain/rag";
import type { ErrorCode } from "@/domain/result";
import type { AuthReader } from "@/ports/auth";
import { runRag, type RagDeps } from "./runRag";

export interface RagSourceRef {
  documentKind: RagCitation["documentKind"];
  page: number;
  /** 화면 표시용: "조사보고서 7쪽" */
  label: string;
}

export type RagResponseBody =
  | {
      ok: true;
      sentences: RagSentence[];
      notFound: boolean;
      /** 답변이 인용한 문서·쪽 (중복 없이, 처음 나온 순서) */
      sources: RagSourceRef[];
      keywordOnly: boolean;
      model: string | null;
    }
  | { ok: false; error: "unauthorized" | "bad_request" | "not_configured" | ErrorCode; message: string };

export interface RagRequestDeps {
  auth: AuthReader | null;
  /** 키·모델이 설정되지 않았으면 null */
  rag: RagDeps | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const RAG_UNAVAILABLE_MESSAGE =
  "AI 조사관이 지금은 답하기 어려워요. 잠시 후 다시 물어봐 주세요. 학습은 그대로 이어서 할 수 있어요.";

const FAILURE_MESSAGE: Record<ErrorCode, string> = {
  rate_limit: "지금 질문이 많아 AI 조사관이 쉬고 있어요. 잠시 후 다시 물어봐 주세요. 학습은 그대로 이어서 할 수 있어요.",
  timeout: RAG_UNAVAILABLE_MESSAGE,
  unavailable: RAG_UNAVAILABLE_MESSAGE,
  bad_output: "보고서 근거로 확인할 수 있는 답을 만들지 못했어요. 질문을 조금 바꿔 다시 물어봐 주세요.",
};

type Reply = { status: number; body: RagResponseBody };

const fail = (status: number, error: Extract<RagResponseBody, { ok: false }>["error"], message: string): Reply => ({
  status,
  body: { ok: false, error, message },
});

/** 요청 본문을 검사한다. 질문은 필수, eventId는 사건 DB id(uuid)이거나 없음 */
export function parseRagBody(body: unknown): { question: string; eventId: string | null } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (typeof b.question !== "string") return null;
  const question = normalizeQuestion(b.question);
  if (question === null) return null;
  if (b.eventId === undefined || b.eventId === null || b.eventId === "") return { question, eventId: null };
  if (typeof b.eventId !== "string" || !UUID.test(b.eventId)) return null;
  return { question, eventId: b.eventId };
}

export function citedSources(sentences: RagSentence[]): RagSourceRef[] {
  const seen = new Set<string>();
  const out: RagSourceRef[] = [];
  for (const s of sentences) {
    for (const c of s.citations) {
      const key = `${c.documentKind}:${c.page}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ documentKind: c.documentKind, page: c.page, label: citationLabel(c) });
    }
  }
  return out;
}

export async function handleRagRequest(deps: RagRequestDeps, body: unknown): Promise<Reply> {
  const user = deps.auth ? await deps.auth.currentUser() : null;
  if (!user) return fail(401, "unauthorized", "로그인하면 AI 조사관에게 물어볼 수 있어요.");

  const input = parseRagBody(body);
  if (!input) return fail(400, "bad_request", "질문을 입력해 주세요.");

  if (!deps.rag) return fail(503, "not_configured", "AI 조사관이 아직 준비되지 않았어요. 학습은 그대로 이어서 할 수 있어요.");

  try {
    const r = await runRag(deps.rag, input);
    if (!r.ok) return fail(503, r.code, FAILURE_MESSAGE[r.code]);
    const { answer, keywordOnly, model } = r.value;
    return {
      status: 200,
      body: { ok: true, sentences: answer.sentences, notFound: answer.notFound, sources: citedSources(answer.sentences), keywordOnly, model },
    };
  } catch {
    // 어댑터가 예상 밖으로 throw해도 스택·키를 내보내지 않는다
    return fail(503, "unavailable", RAG_UNAVAILABLE_MESSAGE);
  }
}
