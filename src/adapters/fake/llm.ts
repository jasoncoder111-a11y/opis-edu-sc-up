/** 테스트용 가짜 AI 구현 (네트워크·무료 한도 소모 없음, TRD 14.4). */
import { err, ok, type ErrorCode } from "@/domain/result";
import type { Embedder, Evaluator, TextGenerator } from "@/ports/llm";

export function fakeTextGenerator(opts: { reply?: string; failWith?: ErrorCode } = {}): TextGenerator {
  return {
    async generate(req) {
      if (opts.failWith) return err(opts.failWith, "fake failure");
      return ok({ text: opts.reply ?? `echo:${req.prompt}`, model: "fake-gen" });
    },
  };
}

export function fakeEvaluator(score = 5): Evaluator {
  return {
    async evaluate(req) {
      return ok(Object.fromEntries(req.rubric.items.map((i) => [i.key, score])));
    },
  };
}

export function fakeEmbedder(dim = 8): Embedder {
  return {
    async embed(texts) {
      const vectors = texts.map((t) => {
        const v = Array.from({ length: dim }, (_, i) => ((t.charCodeAt(i % t.length) || 1) % 13) + 1);
        const norm = Math.hypot(...v);
        return v.map((x) => x / norm);
      });
      return ok({ vectors, model: "fake-embed", dim });
    },
  };
}
