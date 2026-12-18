import { describe, expect, it } from "vitest";
import { groupLearningStats, LEARNING_STATS_MIN_SAMPLE, learningStatsSummary, pctText } from "./learningStats";

const base = {
  scenario_id: "s1",
  scenario_title: "시나리오",
  job_mode: "operator",
  event_folder: "2025-09-19_월성2호기",
  event_date: "2025-09-19",
  event_unit: "월성2호기",
  started: 6,
  completed: 4,
  completion_pct: 67,
};

describe("학습 통계 (groupLearningStats)", () => {
  it("최소 표본은 5명 (DB 함수와 같은 값)", () => {
    expect(LEARNING_STATS_MIN_SAMPLE).toBe(5);
  });

  it("장면 행을 시나리오별로 묶고 신고를 더한다", () => {
    const stats = groupLearningStats([
      { ...base, scene_id: "a", scene_seq: 1, learners: 6, best_pct: 0, reports: 1, signals: ["low_best"], flagged: true },
      { ...base, scene_id: "b", scene_seq: 2, learners: 4, best_pct: null, reports: 3, signals: ["reports"], flagged: false },
      { ...base, scenario_id: "s2", completion_pct: null, started: 2, completed: 1, scene_id: "c", scene_seq: 1, learners: 2, best_pct: null, reports: 0, signals: [], flagged: false },
    ]);
    expect(stats).toHaveLength(2);
    expect(stats[0]).toMatchObject({ scenarioId: "s1", started: 6, completed: 4, completionPct: 67, reports: 4 });
    expect(stats[0].scenes.map((s) => s.sceneId)).toEqual(["a", "b"]);
    expect(stats[0].scenes[0]).toMatchObject({ learners: 6, bestPct: 0, signals: ["low_best"], flagged: true });
    expect(stats[0].scenes[1].bestPct).toBeNull();
    expect(stats[1].completionPct).toBeNull();
    expect(learningStatsSummary(stats)).toEqual({ scenarios: 2, reports: 4, signalScenes: 2, flaggedScenes: 1 });
  });

  it("모르는 신호·범위 밖 비율은 버린다", () => {
    const [s] = groupLearningStats([
      { ...base, completion_pct: 120, scene_id: "a", scene_seq: 1, learners: 6, best_pct: -1, reports: 0, signals: ["x", "high_best"], flagged: "yes" },
    ]);
    expect(s.completionPct).toBeNull();
    expect(s.scenes[0]).toMatchObject({ bestPct: null, signals: ["high_best"], flagged: false });
  });

  it("빈 목록", () => {
    expect(groupLearningStats([])).toEqual([]);
    expect(learningStatsSummary([])).toEqual({ scenarios: 0, reports: 0, signalScenes: 0, flaggedScenes: 0 });
  });

  it("비율 글자: 표본 부족은 안내", () => {
    expect(pctText(67)).toBe("67%");
    expect(pctText(0)).toBe("0%");
    expect(pctText(null)).toBe("— (5명 미만)");
  });
});
