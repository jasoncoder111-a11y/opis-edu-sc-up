import { describe, expect, it } from "vitest";
import { fakeTextGenerator } from "@/adapters/fake/llm";
import { ok } from "@/domain/result";
import { numberSources } from "@/domain/rag";
import type { TextGenerator } from "@/ports/llm";
import { answerWithCitations } from "./answer";

const sources = numberSources([
  {
    eventId: "e-1",
    eventFolder: "2025-09-19_월성2호기",
    eventLabel: "2025.09.19 · 월성2호기",
    documentKind: "investigation",
    page: 7,
    content: "감속재 펌프를 정지한 후 수위 감소가 멈췄다.",
  },
]);

/** 정해 둔 답을 차례로 돌려주고 받은 프롬프트를 기록한다 */
function scripted(replies: string[]): { generator: TextGenerator; prompts: string[] } {
  const prompts: string[] = [];
  return {
    prompts,
    generator: {
      async generate(req) {
        prompts.push(req.prompt);
        return ok({ text: replies[prompts.length - 1] ?? "", model: "fake-gen" });
      },
    },
  };
}

describe("인용 검증을 거친 답변", () => {
  it("첫 답변이 통과하면 한 번만 부른다", async () => {
    const { generator, prompts } = scripted(["펌프를 정지하자 수위 감소가 멈췄습니다 [1]."]);
    const r = await answerWithCitations(generator, "펌프를 정지한 뒤 어떻게 됐나요?", sources);
    expect(r.ok && r.value.attempts).toBe(1);
    expect(r.ok && r.value.model).toBe("fake-gen");
    expect(r.ok && r.value.answer.sentences[0].citations[0]).toMatchObject({ page: 7, eventFolder: "2025-09-19_월성2호기" });
    expect(prompts[0]).toContain("2025.09.19 · 월성2호기 · 조사보고서 7쪽");
    expect(prompts).toHaveLength(1);
  });
  it("검증에 실패하면 문제를 알려 한 번 다시 묻는다", async () => {
    const { generator, prompts } = scripted(["원인은 밸브 누설입니다 [4].", "수위 감소가 멈췄습니다 [1]."]);
    const r = await answerWithCitations(generator, "원인은?", sources);
    expect(r.ok && r.value.attempts).toBe(2);
    expect(prompts[1]).toContain("근거에 없는 번호 [4]");
  });
  it("두 번 모두 실패하면 답변을 버린다", async () => {
    const { generator, prompts } = scripted(["인용 없는 답입니다.", "또 인용 없는 답입니다."]);
    const r = await answerWithCitations(generator, "원인은?", sources);
    expect(r).toMatchObject({ ok: false, code: "bad_output" });
    expect(prompts).toHaveLength(2);
  });
  it("근거가 없으면 모델을 부르지 않고 확인되지 않음", async () => {
    const { generator, prompts } = scripted(["지어낸 답 [1]."]);
    const r = await answerWithCitations(generator, "원인은?", []);
    expect(r.ok && r.value).toMatchObject({ attempts: 0, model: null, answer: { notFound: true } });
    expect(prompts).toHaveLength(0);
  });
  it("모델 장애는 그대로 돌려준다 (다시 묻지 않는다)", async () => {
    const r = await answerWithCitations(fakeTextGenerator({ failWith: "rate_limit" }), "원인은?", sources);
    expect(r).toMatchObject({ ok: false, code: "rate_limit" });
  });
  it("빈 질문은 부르지 않는다", async () => {
    const { generator, prompts } = scripted(["x [1]."]);
    expect((await answerWithCitations(generator, "   ", sources)).ok).toBe(false);
    expect(prompts).toHaveLength(0);
  });
});

describe("근거 대조를 거친 답변 (T4.3)", () => {
  it("인용 번호는 맞아도 근거에 없는 수치를 쓰면 문제를 알려 다시 묻는다", async () => {
    const { generator, prompts } = scripted(["펌프를 정지하고 30분 뒤 수위 감소가 멈췄습니다 [1].", "펌프를 정지하자 수위 감소가 멈췄습니다 [1]."]);
    const r = await answerWithCitations(generator, "펌프를 정지한 뒤 어떻게 됐나요?", sources);
    expect(r.ok && r.value.attempts).toBe(2);
    expect(prompts[1]).toContain("없는 수치(30)");
  });
  it("두 번 모두 근거와 맞지 않으면 버린다", async () => {
    const { generator } = scripted(["원인은 밸브 누설과 배관 균열입니다 [1].", "화재가 일어나 소방대가 출동했습니다 [1]."]);
    expect(await answerWithCitations(generator, "원인은?", sources)).toMatchObject({ ok: false, code: "bad_output" });
  });
});
