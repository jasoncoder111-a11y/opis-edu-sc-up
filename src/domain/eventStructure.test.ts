import { describe, expect, it } from "vitest";
import { clockText, isEmptyStructure, seoulDateTime, structureSummary, timelineByDate, toEventStructure } from "./eventStructure";

describe("사건 구조화 행 → 화면용", () => {
  it("시각 표시: 초가 있으면 초까지", () => {
    expect(clockText("20:55:50")).toBe("20:55:50");
    expect(clockText("20:55:00")).toBe("20:55");
  });

  it("timestamptz를 서울 날짜·시각으로", () => {
    expect(seoulDateTime("2025-09-18T09:20:00+00:00")).toEqual({ date: "2025-09-18", time: "18:20" });
    expect(seoulDateTime("2025-09-18T18:20:00+09:00")).toEqual({ date: "2025-09-18", time: "18:20" });
    expect(seoulDateTime("2025-09-18T16:30:00+00:00")).toEqual({ date: "2025-09-19", time: "01:30" });
    expect(seoulDateTime(null)).toEqual({ date: null, time: null });
    // 원문이 초까지 적은 시각은 초까지 (초가 00이면 HH:MM)
    expect(seoulDateTime("2026-08-11T20:55:50+09:00")).toEqual({ date: "2026-08-11", time: "20:55:50" });
    expect(seoulDateTime("2026-08-11T11:55:50Z")).toEqual({ date: "2026-08-11", time: "20:55:50" });
    expect(seoulDateTime("어제")).toEqual({ date: null, time: null });
  });

  it("순서를 맞추고 모양이 다른 행은 버린다", () => {
    const s = toEventStructure({
      timeline: [
        { seq: 2, occurred_at: "2025-09-19T02:10:00+09:00", actor: null, description: "수위 감소 인지", is_decision_point: true, source_page: 6 },
        { seq: 1, occurred_at: null, actor: " 현장작업자 ", description: "볼트 이완", is_decision_point: false, source_page: 0 },
        { seq: 3, description: "  " },
        "행이 아님",
      ],
      causes: [
        { level: "root", analyst: "kins", description: "안전문화 결여", cause_tags: ["절차 준수", 3], source_page: 17 },
        { level: "direct", analyst: "operator", description: "오링 이탈", cause_tags: null, source_page: 11 },
        { level: "direct", analyst: "kins", description: "오링 손상", source_page: 12 },
        { level: "기타", analyst: "kins", description: "모르는 단계" },
      ],
      actions: [
        { term: "long", description: "절차서 개정", due_text: "2026.6." },
        { term: "short", description: "오링 교체", due_text: "" },
      ],
      lessons: [{ text: "확인 수단을 점검한다", cause_tags: ["확인 수단"] }, { text: null }],
    });
    expect(s.timeline.map((t) => [t.seq, t.date, t.time, t.actor, t.page])).toEqual([
      [1, null, null, "현장작업자", null],
      [2, "2025-09-19", "02:10", null, 6],
    ]);
    expect(s.timeline[1].isDecisionPoint).toBe(true);
    expect(s.causes.map((c) => [c.level, c.description])).toEqual([
      ["direct", "오링 이탈"],
      ["direct", "오링 손상"],
      ["root", "안전문화 결여"],
    ]);
    expect(s.causes[2].tags).toEqual(["절차 준수"]);
    expect(s.actions).toEqual([
      { term: "short", description: "오링 교체", dueText: null },
      { term: "long", description: "절차서 개정", dueText: "2026.6." },
    ]);
    expect(s.lessons).toEqual([{ text: "확인 수단을 점검한다", tags: ["확인 수단"] }]);
  });

  it("비어 있는지", () => {
    expect(isEmptyStructure(toEventStructure({}))).toBe(true);
    expect(isEmptyStructure(toEventStructure({ timeline: null, lessons: [{ text: "교훈" }] }))).toBe(false);
  });

  it("타임라인을 날짜별로 묶는다", () => {
    const t = (seq: number, date: string | null) => ({ seq, date, time: null, actor: null, description: "x", isDecisionPoint: false, page: null });
    const groups = timelineByDate([t(1, "2025-09-18"), t(2, null), t(3, "2025-09-18"), t(4, "2025-09-19")]);
    expect(groups.map((g) => [g.date, g.items.map((i) => i.seq)])).toEqual([
      ["2025-09-18", [1, 2, 3]],
      ["2025-09-19", [4]],
    ]);
    expect(timelineByDate([t(1, null)])[0].date).toBeNull();
  });

  it("3분 요약은 단계마다 첫 원인, 교훈 3개, 판단 지점 수만 뽑는다", () => {
    const s = toEventStructure({
      timeline: [
        { seq: 1, description: "a", is_decision_point: true },
        { seq: 2, description: "b" },
        { seq: 3, description: "c", is_decision_point: true },
      ],
      causes: [
        { level: "root", analyst: "kins", description: "근본1" },
        { level: "direct", analyst: "operator", description: "직접1" },
        { level: "direct", analyst: "kins", description: "직접2" },
      ],
      lessons: [{ text: "l1" }, { text: "l2" }, { text: "l3" }, { text: "l4" }],
    });
    const sum = structureSummary(s);
    expect(sum.causeChain.map((c) => c.description)).toEqual(["직접1", "근본1"]);
    expect(sum.keyLessons.map((l) => l.text)).toEqual(["l1", "l2", "l3"]);
    expect(sum.decisionPoints).toBe(2);
    expect(structureSummary(toEventStructure({}))).toEqual({ causeChain: [], keyLessons: [], decisionPoints: 0 });
  });
});
