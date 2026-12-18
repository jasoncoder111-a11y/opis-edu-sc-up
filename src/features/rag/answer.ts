/**
 * 근거 청크로 답변을 만들고 인용을 검증한다 (T4.2·T4.3, 04_TRD 7절 후처리).
 * 검증에 실패하면 문제를 알려 한 번만 다시 묻고, 그래도 실패하면 답변을 버린다(bad_output).
 * 검색·한도·캐시·라우트는 여기서 다루지 않는다 (T4.1·T4.4).
 * log가 있으면 모델 호출마다 한 줄(용도 rag) 남긴다. 인용 검증에 떨어진 호출은 오류 bad_citation (T6.5).
 */
import { err, ok, type Result } from "@/domain/result";
import {
  buildRagPrompt,
  checkAnswer,
  normalizeQuestion,
  RAG_NOT_FOUND_ANSWER,
  type RagAnswer,
  type RagSource,
} from "@/domain/rag";
import type { AiUsageLog } from "@/domain/aiCallLog";
import type { TextGenerator } from "@/ports/llm";
import { markBadCitation, timedCall } from "./callLog";

export interface RagReply {
  answer: RagAnswer;
  /** 답변을 만든 모델. 호출 없이 끝났으면 null */
  model: string | null;
  /** 모델 호출 횟수 (0~2) */
  attempts: number;
}

export async function answerWithCitations(
  generator: TextGenerator,
  question: string,
  sources: RagSource[],
  log?: AiUsageLog,
): Promise<Result<RagReply>> {
  const q = normalizeQuestion(question);
  if (q === null) return err("bad_output", "질문이 비어 있습니다");
  // 근거가 없으면 모델을 부르지 않는다: 지어낼 여지를 주지 않고 한도도 쓰지 않는다
  if (sources.length === 0) return ok({ answer: RAG_NOT_FOUND_ANSWER, model: null, attempts: 0 });

  let problems: string[] = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    const { result: r, entry } = await timedCall(log, "rag", () => generator.generate(buildRagPrompt(q, sources, problems)));
    if (!r.ok) return r;
    const check = checkAnswer(r.value.text, sources);
    if (check.ok) return ok({ answer: check.answer, model: r.value.model, attempts: attempt });
    markBadCitation(entry);
    problems = check.problems;
  }
  return err("bad_output", "인용 검증을 통과하지 못해 답변을 버렸습니다");
}
