import { describe, expect, it } from "vitest";
import { applyCompletion, emptyProgress, normalizeProgress, removeNote } from "./progress";

const base = {
  scenarioId: "sc1",
  event: { id: "e1", inesGrade: 1, safetyCultureUpgrade: true },
  bestChoices: 2,
  mistakes: [{ eventId: "e1", scenarioId: "sc1", sceneId: "s2", body: "함정" }],
  today: "2026-12-12",
  now: "2026-12-12T01:00:00Z",
};

describe("완료 처리", () => {
  it("XP·연속일·도감·노트를 한 번에 반영", () => {
    const r = applyCompletion(emptyProgress, base);
    expect(r.xpGained).toBe(90);
    expect(r.newCard).toBe(true);
    expect(r.progress.collection.e1.rarity).toBe("rare");
    expect(r.progress.streak.current).toBe(1);
    expect(r.progress.notes).toHaveLength(1);
  });
  it("다시 풀면 카드·노트 중복 없음", () => {
    const once = applyCompletion(emptyProgress, base).progress;
    const twice = applyCompletion(once, base);
    expect(twice.newCard).toBe(false);
    expect(twice.xpGained).toBe(10);
    expect(twice.progress.notes).toHaveLength(1);
    expect(twice.progress.completedScenarios).toEqual(["sc1"]);
  });
  it("노트 삭제", () => {
    const p = applyCompletion(emptyProgress, base).progress;
    expect(removeNote(p, p.notes[0].id).notes).toHaveLength(0);
  });
  it("깨진 저장값을 안전하게 복원", () => {
    expect(normalizeProgress(null)).toEqual(emptyProgress);
    expect(normalizeProgress({ xp: "x", notes: 3 }).xp).toBe(0);
  });
});
