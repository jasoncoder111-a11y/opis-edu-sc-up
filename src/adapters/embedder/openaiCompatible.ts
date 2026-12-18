/**
 * OpenAI 호환 /embeddings 어댑터 (04_TRD 7절·14.1). 질문 임베딩에 쓴다.
 * 저장된 청크와 같은 형식이어야 검색이 맞는다: 앞 1024차원으로 자르고 L2 정규화 (pipeline/ai/embed.py의 fit과 같다).
 * 실패하면 Result로 돌려주고, 호출한 쪽은 임베딩 없이 키워드 검색만으로 진행한다.
 */
import { usageFrom, type AiTokenUsage } from "@/domain/aiCallLog";
import { err, ok, type Result } from "@/domain/result";
import type { Embedder } from "@/ports/llm";
import { isRecord, postJson, type OpenAICompatibleOptions } from "@/adapters/llm/openaiCompatible";

export const EMBED_DIM = 1024;

/** 앞 dim차원으로 자르고 L2 정규화한다. 차원이 모자라거나 길이가 0이면 null (0으로 채우면 검색이 조용히 틀어진다) */
export function fitVector(vec: readonly number[], dim = EMBED_DIM): number[] | null {
  if (vec.length < dim) return null;
  const cut = vec.slice(0, dim);
  let sum = 0;
  for (const x of cut) {
    if (typeof x !== "number" || !Number.isFinite(x)) return null;
    sum += x * x;
  }
  const norm = Math.sqrt(sum);
  return norm === 0 ? null : cut.map((x) => x / norm);
}

export function openAICompatibleEmbedder(
  opts: Omit<OpenAICompatibleOptions, "temperature"> & { dim?: number },
): Embedder {
  const dim = opts.dim ?? EMBED_DIM;
  return {
    async embed(texts): Promise<Result<{ vectors: number[][]; model: string; dim: number; usage?: AiTokenUsage }>> {
      if (texts.length === 0) return ok({ vectors: [], model: opts.model, dim });
      const r = await postJson(opts, "/embeddings", { model: opts.model, input: texts });
      if (!r.ok) return r;
      const rows = isRecord(r.value) && Array.isArray(r.value.data) ? r.value.data : null;
      if (!rows || rows.length !== texts.length) return err("bad_output", "임베딩 개수가 입력과 다릅니다");
      const vectors: number[][] = new Array(texts.length);
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const index = isRecord(row) && typeof row.index === "number" ? row.index : i;
        const raw = isRecord(row) && Array.isArray(row.embedding) ? (row.embedding as number[]) : null;
        const fitted = raw ? fitVector(raw, dim) : null;
        if (!fitted || !Number.isInteger(index) || index < 0 || index >= texts.length || vectors[index]) {
          return err("bad_output", "임베딩 형식이 맞지 않습니다");
        }
        vectors[index] = fitted;
      }
      return ok({ vectors, model: opts.model, dim, usage: { tokensIn: usageFrom(r.value).tokensIn, tokensOut: null } });
    },
  };
}
