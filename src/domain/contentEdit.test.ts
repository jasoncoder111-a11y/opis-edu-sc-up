import { describe, expect, it } from "vitest";
import {
  choiceWarnings,
  citationLine,
  describeEdit,
  draftWarnings,
  editFieldLabel,
  editInitialText,
  parseEditTarget,
  parseEditValue,
  sceneWarnings,
  structureItemWarnings,
} from "./contentEdit";

const ID = "73000000-0000-0000-0000-000000000001";

describe("parseEditTarget", () => {
  it("목록 안의 표·열만 받는다", () => {
    expect(parseEditTarget("choices", ID, "outcome_text")).toMatchObject({ table: "choices", column: "outcome_text", field: { label: "실제로는" } });
    expect(parseEditTarget("timeline_items", ID, "source_page")?.field.kind).toBe("page");
  });
  it("게시 상태·목록 밖 열·이상한 id는 거절", () => {
    expect(parseEditTarget("scenes", ID, "status")).toBeNull();
    expect(parseEditTarget("scenarios", ID, "reviewed_at")).toBeNull();
    expect(parseEditTarget("choices", ID, "toString")).toBeNull();
    expect(parseEditTarget("__proto__", ID, "label")).toBeNull();
    expect(parseEditTarget("choices", "x", "label")).toBeNull();
    expect(parseEditTarget(null, ID, "label")).toBeNull();
  });
});

describe("parseEditValue", () => {
  it("글: 앞뒤 공백 정리, 필수 칸은 비울 수 없다", () => {
    expect(parseEditValue("text", "  장면  ")).toEqual({ ok: true, value: "장면" });
    expect(parseEditValue("text", "   ").ok).toBe(false);
    expect(parseEditValue("optionalText", "")).toEqual({ ok: true, value: null });
    expect(parseEditValue("text", "가".repeat(2001)).ok).toBe(false);
  });
  it("줄 목록: 빈 줄을 뺀다", () => {
    expect(parseEditValue("lines", "하나\n\n 둘 \r\n")).toEqual({ ok: true, value: ["하나", "둘"] });
    expect(parseEditValue("lines", "")).toEqual({ ok: true, value: [] });
    expect(parseEditValue("lines", Array.from({ length: 21 }, (_, i) => `${i}`).join("\n")).ok).toBe(false);
  });
  it("쪽: 양의 정수 또는 비움", () => {
    expect(parseEditValue("page", " 12 ")).toEqual({ ok: true, value: 12 });
    expect(parseEditValue("page", "")).toEqual({ ok: true, value: null });
    expect(parseEditValue("page", "0").ok).toBe(false);
    expect(parseEditValue("page", "3.5").ok).toBe(false);
    expect(parseEditValue("page", "-1").ok).toBe(false);
  });
  it("근거 쪽: 문서·쪽·절을 줄마다 읽는다", () => {
    expect(parseEditValue("citations", "조사보고서 12쪽\n등급평가 3쪽 · 2. 사건경위\n조사 5")).toEqual({
      ok: true,
      value: [
        { document: "investigation", page: 12 },
        { document: "grade", page: 3, section: "2. 사건경위" },
        { document: "investigation", page: 5 },
      ],
    });
    const bad = parseEditValue("citations", "조사보고서 12쪽\n보도자료 3쪽");
    expect(bad).toMatchObject({ ok: false });
    expect(!bad.ok && bad.message).toContain("2번째 줄");
    expect(parseEditValue("citations", "조사보고서 0쪽").ok).toBe(false);
  });
  it("처음 글로 되돌리면 같은 값 (왕복)", () => {
    const value = [{ document: "grade" as const, page: 3, section: "2. 사건경위" }, { document: "investigation" as const, page: 7 }];
    expect(parseEditValue("citations", editInitialText("citations", value))).toEqual({ ok: true, value });
    expect(editInitialText("lines", ["a", "b"])).toBe("a\nb");
    expect(editInitialText("optionalText", null)).toBe("");
    expect(editInitialText("page", 4)).toBe("4");
  });
});

describe("고친 기록", () => {
  it("reason_code → 이름", () => {
    expect(editFieldLabel("choices.missed_cues")).toBe("놓친 단서");
    expect(editFieldLabel("x.y")).toBe("내용");
    expect(editFieldLabel(null)).toBe("내용");
  });
  it("이전·이후 값을 읽기 좋게", () => {
    expect(describeEdit("scenes.narrative", JSON.stringify({ id: ID, before: "옛 글", after: "새 글" }))).toEqual({
      label: "장면 서술",
      before: "옛 글",
      after: "새 글",
    });
    expect(
      describeEdit("choices.citations", JSON.stringify({ before: [], after: [{ document: "investigation", page: 4 }] })),
    ).toEqual({ label: "근거 쪽", before: "(비움)", after: "조사보고서 4쪽" });
    expect(describeEdit("choices.evidence", "깨진 글")).toEqual({ label: "원문 발췌", before: "(비움)", after: "(비움)" });
  });
  it("citationLine", () => {
    expect(citationLine({ document: "investigation" })).toBe("조사보고서");
  });
});

describe("규칙 경고", () => {
  const ok = {
    label: "확인한다",
    outcomeText: "실제로 정지했다.",
    whyPlausible: "그럴듯했다",
    missedCues: "경보",
    correctAction: "보고",
    citations: [{ document: "investigation" as const, page: 3 }],
  };
  it("문제가 없으면 빈 목록", () => {
    expect(choiceWarnings(ok)).toEqual([]);
  });
  it("인용 없음이 맨 앞", () => {
    expect(choiceWarnings({ ...ok, citations: [] })[0]).toBe("근거 인용이 없어요");
    expect(choiceWarnings({ ...ok, citations: [{ document: "grade" }] })).toContain("쪽 번호 없는 인용이 있어요");
  });
  it("빈 해설·가정 결과·비난 표현", () => {
    const w = choiceWarnings({ ...ok, missedCues: null, outcomeText: "정지했다면 괜찮았다", correctAction: "작업자 실수를 줄인다" });
    expect(w).toContain("결과·해설 칸 중 빈 칸이 있어요");
    expect(w.some((x) => x.includes("가정·예상"))).toBe(true);
    expect(w).toContain("비난 표현 '작업자 실수'이(가) 있어요");
  });
  it("장면·구조화", () => {
    expect(sceneWarnings({ narrative: "a", question: "b", visibleInfo: [] })).toEqual(["보이는 정보가 없어요"]);
    expect(structureItemWarnings("timeline_items", "경과", null)).toEqual(["근거 쪽이 없어요"]);
    expect(structureItemWarnings("causes", "원인", 3)).toEqual([]);
    expect(structureItemWarnings("actions", "조치", null)).toEqual([]);
    expect(structureItemWarnings("lessons", "부주의를 막는다", null)).toEqual(["비난 표현 '부주의'이(가) 있어요"]);
  });
});

describe("draftWarnings", () => {
  it("고치는 칸만 본다", () => {
    expect(draftWarnings("choices", "citations", "")).toEqual(["근거 인용이 없어요"]);
    expect(draftWarnings("choices", "citations", "등급평가")).toEqual(["쪽 번호 없는 인용이 있어요"]);
    expect(draftWarnings("choices", "citations", "조사보고서 3쪽")).toEqual([]);
    expect(draftWarnings("timeline_items", "source_page", "")).toEqual(["근거 쪽이 없어요"]);
    expect(draftWarnings("scenes", "visible_info", "\n")).toEqual(["보이는 정보가 없어요"]);
    expect(draftWarnings("choices", "outcome_text", "보고했다면 막을 수 있었다")[0]).toContain("가정·예상");
    expect(draftWarnings("lessons", "text", "안일한 태도")).toEqual(["비난 표현 '안일'이(가) 있어요"]);
    expect(draftWarnings("choices", "citations", "보도자료 1쪽")).toEqual([]);
    expect(draftWarnings("scenes", "status", "x")).toEqual([]);
  });
});
