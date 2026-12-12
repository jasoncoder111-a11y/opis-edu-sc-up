/** 어댑터 계약 테스트 (LSP, T0.10). 실제 어댑터가 생기면 같은 묶음을 그대로 적용한다. */
import { describe, expect, it } from "vitest";
import type { Embedder, TextGenerator } from "@/ports/llm";
import { fakeEmbedder, fakeEvaluator, fakeTextGenerator } from "./llm";

export function textGeneratorContract(name: string, make: () => TextGenerator, makeFailing: () => TextGenerator) {
  describe(`TextGenerator 계약: ${name}`, () => {
    it("성공 시 text와 model을 돌려준다", async () => {
      const r = await make().generate({ system: "s", prompt: "안녕" });
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(typeof r.value.text).toBe("string");
        expect(r.value.model).toBeTruthy();
      }
    });
    it("실패는 throw 대신 Result로 돌려준다", async () => {
      const r = await makeFailing().generate({ system: "s", prompt: "x" });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(["rate_limit", "timeout", "bad_output", "unavailable"]).toContain(r.code);
    });
  });
}

export function embedderContract(name: string, make: () => Embedder) {
  describe(`Embedder 계약: ${name}`, () => {
    it("입력 수만큼 같은 차원의 정규화 벡터", async () => {
      const r = await make().embed(["가", "나다"]);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.value.vectors).toHaveLength(2);
        for (const v of r.value.vectors) {
          expect(v).toHaveLength(r.value.dim);
          expect(Math.hypot(...v)).toBeCloseTo(1, 5);
        }
      }
    });
  });
}

textGeneratorContract("fake", () => fakeTextGenerator(), () => fakeTextGenerator({ failWith: "rate_limit" }));
embedderContract("fake", () => fakeEmbedder());

describe("Evaluator fake", () => {
  it("루브릭 항목마다 점수", async () => {
    const r = await fakeEvaluator(4).evaluate({
      draft: {},
      rubric: { items: [{ key: "citation", label: "근거", passScore: 5 }] },
      sources: [],
    });
    expect(r).toEqual({ ok: true, value: { citation: 4 } });
  });
});
