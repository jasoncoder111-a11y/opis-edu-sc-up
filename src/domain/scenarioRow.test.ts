import { describe, expect, it } from "vitest";
import { toCitations, toScenario, type ScenarioRow } from "./scenarioRow";
import { validateScenario } from "./scenario";

const ROW: ScenarioRow = {
  id: "20000000-0000-0000-0000-000000000003",
  job_mode: "operator",
  title: "운전원 시나리오",
  summary: null,
  difficulty: 2,
  status: "published",
  qa_status: "needs_attention",
  reviewed_at: "2026-12-12T01:00:00+00:00",
  cause_chain: ["원인"],
  lessons: null,
  events: { source_folder: "2025-09-19_월성2호기" },
  scenes: [
    {
      id: "s2", seq: 2, clock_label: null, narrative: "둘째", question: "다음은?", visible_info: ["b", 3],
      choices: [
        { id: "c3", seq: 2, label: "B", is_best: false, outcome_text: "o", why_plausible: "w", missed_cues: "m", correct_action: "c", citations: [{ document: "grade", page: 2 }] },
        { id: "c2", seq: 1, label: "A", is_best: true, outcome_text: "o", why_plausible: "w", missed_cues: "m", correct_action: "c", citations: [{ document: "investigation", page: 6, section: "2.2", document_id: "x" }] },
      ],
    },
    {
      id: "s1", seq: 1, clock_label: "18:00", narrative: "첫째", question: "무엇을?", visible_info: "잘못된 값",
      choices: [
        { id: "c1", seq: 1, label: "A", is_best: true, outcome_text: null, why_plausible: "w", missed_cues: "m", correct_action: "c", citations: [{ document: "pdf", page: 1 }, { document: "grade", page: 4 }] },
        { id: "c0", seq: 2, label: "B", is_best: false, outcome_text: "o", why_plausible: "w", missed_cues: "m", correct_action: "c", citations: [{ document: "grade" }] },
      ],
    },
  ],
};

describe("toScenario", () => {
  it("DB 행을 앱 Scenario로 (장면·선택지 순서, 사건 id = source_folder, 예시 아님)", () => {
    const s = toScenario(ROW)!;
    expect(s.eventId).toBe("2025-09-19_월성2호기");
    expect(s.isSample).toBe(false);
    expect(s.reviewedAt).toBe("2026-12-12T01:00:00+00:00");
    expect(s.scenes.map((x) => x.id)).toEqual(["s1", "s2"]);
    expect(s.scenes[1].choices.map((c) => c.id)).toEqual(["c2", "c3"]);
    expect(s.scenes[1].visibleInfo).toEqual(["b"]);
    expect(s.scenes[0].visibleInfo).toEqual([]);
    expect(s.scenes[0].clockLabel).toBe("18:00");
    expect(s.scenes[0].choices[0].outcomeText).toBe("");
    expect(s.summary).toBe("");
    expect(s.lessons).toEqual([]);
    expect(validateScenario(s)).toEqual([]);
  });

  it("사건 연결이나 장면이 없으면 쓰지 않는다", () => {
    expect(toScenario({ ...ROW, events: null })).toBeNull();
    expect(toScenario({ ...ROW, scenes: [] })).toBeNull();
  });
});

describe("toCitations", () => {
  it("모르는 문서 종류·형식은 버리고 document_id는 앱에 넘기지 않는다", () => {
    expect(toCitations([{ document: "investigation", page: 6, section: "2.2", document_id: "x" }, { document: "pdf" }, null, "x"])).toEqual([
      { document: "investigation", page: 6, section: "2.2" },
    ]);
    expect(toCitations("x")).toEqual([]);
  });
});
