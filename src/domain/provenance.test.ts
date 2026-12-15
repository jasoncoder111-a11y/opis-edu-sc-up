import { describe, expect, it } from "vitest";
import { seoulDate, sourceFile, toProvenance, toSourceRefs } from "./provenance";

describe("AI 출처 기록 → ⓘ 패널", () => {
  it("ai_provenance 행을 화면 값으로 (모양이 다른 값은 버린다)", () => {
    const p = toProvenance({
      model: " gen-model ",
      models_used: ["gen-model", "eval-model", "eval-model", 3],
      generated_at: "2026-12-13T16:00:00+00:00",
      source_refs: [{ document: "investigation", page: 6 }],
      qa_iterations: 3,
      qa_scores: { citation: 5, style: "4" },
    });
    expect(p).toEqual({
      model: "gen-model",
      modelsUsed: ["eval-model"],
      generatedAt: "2026-12-13T16:00:00+00:00",
      sourceRefs: [{ document: "investigation", page: 6 }],
      qaIterations: 3,
      qaScores: { citation: 5 },
      authored: false,
    });
    expect(toProvenance({ profile_name: "authored" })?.authored).toBe(true);
    expect(toProvenance(null)).toBeNull();
    expect(toProvenance({ generated_at: "어제", qa_iterations: -1 })).toMatchObject({
      model: null,
      generatedAt: null,
      qaIterations: 0,
      qaScores: null,
      sourceRefs: [],
    });
  });

  it("근거 쪽: 중복 제거, 조사보고서 먼저·쪽 순, 잘못된 쪽은 버린다", () => {
    expect(
      toSourceRefs([
        { document: "grade", page: 2 },
        { document: "investigation", page: 11 },
        { document: "investigation", page: 6 },
        { document: "investigation", page: 6 },
        { document: "investigation", page: 0 },
        { document: "memo", page: 1 },
        "p.3",
      ]),
    ).toEqual([
      { document: "investigation", page: 6 },
      { document: "investigation", page: 11 },
      { document: "grade", page: 2 },
    ]);
    expect(toSourceRefs("[]")).toEqual([]);
  });

  it("생성일은 서울 날짜로", () => {
    expect(seoulDate("2026-12-13T16:00:00+00:00")).toBe("2026.12.14");
    expect(seoulDate(null)).toBeNull();
    expect(seoulDate("모름")).toBeNull();
  });

  it("문서 종류 → 원문 파일", () => {
    const files = ["월성2_사건조사보고서.pdf", "월성2_등급평가.pdf"];
    expect(sourceFile(files, "investigation")).toBe("월성2_사건조사보고서.pdf");
    expect(sourceFile(files, "grade")).toBe("월성2_등급평가.pdf");
    expect(sourceFile([], "grade")).toBeUndefined();
  });
});
