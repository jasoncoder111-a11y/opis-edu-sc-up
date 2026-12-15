import { describe, expect, it } from "vitest";
import { answerText, supabaseRagCache, toCachedSentences } from "./ragCache";

const event = { eventId: "e-1", eventFolder: "2025-09-19_월성2호기", eventLabel: "2025.09.19 · 월성2호기" };
const sentence = { text: "펌프를 정지했습니다.", citations: [{ n: 1, ...event, documentKind: "investigation", page: 7 }] };

describe("RAG 답변 캐시 어댑터", () => {
  it("저장된 문장 배열을 화면용 문장으로 읽는다", () => {
    expect(toCachedSentences([sentence, { text: "일부는 확인되지 않습니다.", citations: [] }])).toEqual([
      sentence,
      { text: "일부는 확인되지 않습니다.", citations: [] },
    ]);
  });
  it.each([
    ["null", null],
    ["빈 배열", []],
    ["글 없음", [{ citations: [] }]],
    ["문서 종류가 다름", [{ text: "a", citations: [{ n: 1, ...event, documentKind: "memo", page: 1 }] }]],
    ["쪽이 0", [{ text: "a", citations: [{ n: 1, ...event, documentKind: "grade", page: 0 }] }]],
    ["사건 없는 예전 인용", [{ text: "a", citations: [{ n: 1, documentKind: "grade", page: 1 }] }]],
    ["사건 폴더명이 빔", [{ text: "a", citations: [{ n: 1, ...event, eventFolder: "", documentKind: "grade", page: 1 }] }]],
  ])("모양이 다르면 캐시 없음으로 본다 (%s)", (_name, value) => {
    expect(toCachedSentences(value)).toBeNull();
  });
  it("사람이 읽을 답변 글은 문장 뒤에 사건·문서·쪽을 붙인다", () => {
    expect(answerText([sentence as Parameters<typeof answerText>[0][number]])).toBe(
      "펌프를 정지했습니다. [2025.09.19 · 월성2호기 · 조사보고서 7쪽]",
    );
  });
  it("서버 전용 키가 없으면 캐시를 쓰지 않는다", () => {
    expect(supabaseRagCache({})).toBeNull();
  });
});
