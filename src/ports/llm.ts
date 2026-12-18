/** AI 용도별 포트 (TRD 14.3, ISP). 구현은 adapters/에만 둔다. */
import type { AiTokenUsage } from "@/domain/aiCallLog";
import type { Result } from "@/domain/result";

export interface Rubric {
  items: { key: string; label: string; passScore: number }[];
}
export type QaScores = Record<string, number>;
export interface Chunk {
  documentId: string;
  page: number;
  content: string;
}

export interface TextGenerator {
  generate(req: { system: string; prompt: string; jsonSchema?: object }): Promise<
    Result<{ text: string; model: string; usage?: AiTokenUsage }>
  >;
}
export interface Evaluator {
  evaluate(req: { draft: unknown; rubric: Rubric; sources: Chunk[] }): Promise<Result<QaScores>>;
}
export interface Embedder {
  embed(texts: string[]): Promise<Result<{ vectors: number[][]; model: string; dim: number; usage?: AiTokenUsage }>>;
}
