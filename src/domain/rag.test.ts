import { describe, expect, it } from "vitest";
import {
  buildRagPrompt,
  checkAnswer,
  citationLabel,
  normalizeQuestion,
  numberSources,
  ragEventLabel,
  RAG_MAX_QUESTION,
  RAG_NOT_FOUND,
  sourceLabel,
  splitSentences,
  type RagSource,
} from "./rag";

/** 보고 있는 사건(월성2)과, 같은 쪽 번호를 가진 다른 사건(고리2) */
const wolsong = { eventId: "e-1", eventFolder: "2025-09-19_월성2호기", eventLabel: ragEventLabel("2025-09-19", "월성2호기") };
const kori = { eventId: "e-2", eventFolder: "2024-01-01_고리2호기", eventLabel: ragEventLabel("2024-01-01", "고리2호기") };

const sources: RagSource[] = numberSources([
  { ...wolsong, documentKind: "investigation", page: 7, section: "2.2 사건 전개과정", content: "감속재 펌프를 정지한 후 수위 감소가 멈췄다." },
  { ...wolsong, documentKind: "investigation", page: 9, section: null, content: "원안위 지역사무소에 구두보고하였다." },
  { ...wolsong, documentKind: "grade", page: 3, content: "INES 0등급으로 평가하였다." },
  { ...kori, documentKind: "investigation", page: 7, content: "충전펌프를 수동으로 정지하였다." },
]);

describe("질문·근거 준비", () => {
  it("질문은 공백을 정리하고 길이를 자른다", () => {
    expect(normalizeQuestion("  펌프는\n왜   정지했나요? ")).toBe("펌프는 왜 정지했나요?");
    expect(normalizeQuestion(" \n ")).toBeNull();
    expect(normalizeQuestion("가".repeat(900))).toHaveLength(RAG_MAX_QUESTION);
  });
  it("근거는 순서대로 번호를 붙이고 8개까지만", () => {
    expect(sources.map((s) => s.n)).toEqual([1, 2, 3, 4]);
    expect(numberSources(Array.from({ length: 12 }, () => sources[0]))).toHaveLength(8);
  });
  it("프롬프트에 번호·사건·문서·쪽과 질문이 들어간다", () => {
    const { system, prompt } = buildRagPrompt("펌프는 왜 정지했나요?", sources);
    expect(system).toContain(RAG_NOT_FOUND);
    expect(system).toContain("어느 사건인지 밝히고");
    expect(prompt).toContain("[1] (2025.09.19 · 월성2호기 · 조사보고서 7쪽, 2.2 사건 전개과정)");
    expect(prompt).toContain("[3] (2025.09.19 · 월성2호기 · 등급평가 3쪽)");
    expect(prompt).toContain("[4] (2024.01.01 · 고리2호기 · 조사보고서 7쪽)");
    expect(prompt).toContain("# 질문\n펌프는 왜 정지했나요?");
    expect(prompt).not.toContain("지난 답변의 문제");
    expect(buildRagPrompt("q", sources, ["인용이 없는 문장입니다"]).prompt).toContain("- 인용이 없는 문장입니다");
  });
  it("인용 표시는 문서와 쪽", () => {
    expect(citationLabel({ documentKind: "grade", page: 3 })).toBe("등급평가 3쪽");
  });
  it("사건 표시는 사건 목록과 같은 모양이고, 출처 표시는 사건까지 적는다", () => {
    expect(ragEventLabel("2025-09-19", "월성2호기")).toBe("2025.09.19 · 월성2호기");
    expect(sourceLabel({ ...kori, documentKind: "investigation", page: 7 })).toBe("2024.01.01 · 고리2호기 · 조사보고서 7쪽");
  });
});

describe("문장 나누기", () => {
  it("마침표 뒤 인용은 앞 문장에 붙인다", () => {
    expect(splitSentences("펌프를 정지했습니다. [1] 그 뒤 보고했습니다 [2].")).toEqual([
      "펌프를 정지했습니다. [1]",
      "그 뒤 보고했습니다 [2].",
    ]);
  });
  it("소수점·목록 기호로는 나누지 않는다", () => {
    expect(splitSentences("- 수위는 7,436 mm였습니다 [1].\n2. 유량은 3.5 L/s였습니다 [1].")).toEqual([
      "수위는 7,436 mm였습니다 [1].",
      "유량은 3.5 L/s였습니다 [1].",
    ]);
  });
});

describe("인용 검증", () => {
  it("문장마다 검색된 근거를 인용하면 통과하고 사건·문서·쪽으로 바꾼다", () => {
    const r = checkAnswer("펌프를 정지하자 수위 감소가 멈췄습니다 [1]. 이후 구두보고했습니다 [2][3].", sources);
    expect(r).toEqual({
      ok: true,
      answer: {
        notFound: false,
        sentences: [
          { text: "펌프를 정지하자 수위 감소가 멈췄습니다.", citations: [{ n: 1, ...wolsong, documentKind: "investigation", page: 7 }] },
          {
            text: "이후 구두보고했습니다.",
            citations: [
              { n: 2, ...wolsong, documentKind: "investigation", page: 9 },
              { n: 3, ...wolsong, documentKind: "grade", page: 3 },
            ],
          },
        ],
      },
    });
  });
  it("다른 사건의 근거를 인용하면 그 사건이 인용에 남는다 (같은 문서·쪽이어도 구분된다)", () => {
    const r = checkAnswer("월성2호기에서는 감속재 펌프를 정지했습니다 [1]. 고리2호기에서는 충전펌프를 정지했습니다 [4].", sources);
    expect(r.ok && r.answer.sentences.map((s) => s.citations[0])).toEqual([
      { n: 1, ...wolsong, documentKind: "investigation", page: 7 },
      { n: 4, ...kori, documentKind: "investigation", page: 7 },
    ]);
  });
  it("[1, 2]처럼 묶어 쓴 인용과 같은 번호 반복도 읽는다", () => {
    const r = checkAnswer("보고했습니다 [1, 2][2].", sources);
    expect(r.ok && r.answer.sentences[0].citations.map((c) => c.n)).toEqual([1, 2]);
  });
  it("검색되지 않은 번호를 인용하면 실패", () => {
    const r = checkAnswer("펌프를 정지했습니다 [1]. 원인은 밸브 누설입니다 [7].", sources);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems).toEqual(['근거에 없는 번호 [7]를 인용했습니다: "원인은 밸브 누설입니다."']);
  });
  it("인용 없는 문장이 하나라도 있으면 실패", () => {
    const r = checkAnswer("펌프를 정지했습니다 [1]. 절차서에 따라 30분 안에 보고해야 합니다.", sources);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems[0]).toContain("인용이 없는 문장입니다");
  });
  it("빈 답변은 실패", () => {
    expect(checkAnswer("  \n ", sources).ok).toBe(false);
  });
  it("확인되지 않음만 답하면 정해진 안내로 통과", () => {
    const r = checkAnswer(`${RAG_NOT_FOUND}`, sources);
    expect(r).toEqual({
      ok: true,
      answer: { notFound: true, sentences: [{ text: "보고서에서 확인되지 않습니다.", citations: [] }] },
    });
  });
  it("일부만 답한 경우: 확인되지 않는다는 문장은 인용 없이 허용", () => {
    const r = checkAnswer("펌프를 정지했습니다 [1]. 정지 시각은 보고서에서 확인되지 않습니다.", sources);
    expect(r.ok && r.answer.notFound).toBe(false);
    expect(r.ok && r.answer.sentences).toHaveLength(2);
  });
  it("근거가 없는데 인용하면 실패", () => {
    expect(checkAnswer("펌프를 정지했습니다 [1].", []).ok).toBe(false);
  });
});
