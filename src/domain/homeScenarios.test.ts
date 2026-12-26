import { describe, expect, it } from "vitest";
import { continueScenarios, preferReviewed, scenarioForEvent, type HomeScenario } from "./homeScenarios";
import type { JobMode, Scenario } from "./scenario";

const full = (id: string, jobMode: JobMode, over: Partial<Scenario> = {}): Scenario => ({
  id, eventId: "E1", jobMode, title: id, summary: "", difficulty: 1, status: "published", qaStatus: "passed",
  isSample: false, reviewedAt: "2026-12-26T00:00:00Z", causeChain: [], lessons: [], scenes: [], ...over,
});
const sample = full("sample", "maintenance", { isSample: true, reviewedAt: null });
const home = (id: string, jobMode: JobMode, sceneCount = 4, eventId = "E1"): HomeScenario => ({ id, eventId, title: id, jobMode, sceneCount });

describe("preferReviewed", () => {
  it("같은 사건·직무에 게시한 시나리오가 있으면 예시를 뺀다", () => {
    expect(preferReviewed([sample, full("db", "maintenance")]).map((s) => s.id)).toEqual(["db"]);
  });
  it("다른 직무·다른 사건만 게시됐거나 게시한 것이 없으면 예시를 둔다", () => {
    expect(preferReviewed([sample])).toEqual([sample]);
    expect(preferReviewed([sample, full("op", "operator")])).toHaveLength(2);
    expect(preferReviewed([sample, full("e2", "maintenance", { eventId: "E2" })])).toHaveLength(2);
  });
});

describe("scenarioForEvent", () => {
  const list = [home("m", "maintenance"), home("o", "operator"), home("x", "other", 4, "E2")];
  it("내 직무 시나리오를 먼저, 없으면 첫 번째", () => {
    expect(scenarioForEvent(list, "E1", "operator")?.id).toBe("o");
    expect(scenarioForEvent(list, "E1", "other")?.id).toBe("m");
    expect(scenarioForEvent(list, "E1", null)?.id).toBe("m");
  });
  it("시나리오가 없는 사건이면 undefined", () => {
    expect(scenarioForEvent(list, "E9", "operator")).toBeUndefined();
  });
});

describe("continueScenarios", () => {
  const list = [home("m4", "maintenance"), home("o5", "operator", 5), home("o4", "operator"), home("x4", "other"), home("o4b", "operator")];
  it("마친 것을 빼고 내 직무 → 장면 적은 순으로 3개까지", () => {
    expect(continueScenarios(list, ["o4"], "operator").map((s) => s.id)).toEqual(["o4b", "o5", "m4"]);
  });
  it("모두 마쳤으면 빈 목록", () => {
    expect(continueScenarios(list, list.map((s) => s.id), "operator")).toEqual([]);
  });
});
