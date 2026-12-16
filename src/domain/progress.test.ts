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
  it("직무는 세 가지만 받고 그 밖은 null", () => {
    expect(normalizeProgress({ jobMode: "maintenance" }).jobMode).toBe("maintenance");
    expect(normalizeProgress({ jobMode: "admin" }).jobMode).toBeNull();
    expect(normalizeProgress({ jobMode: 3 }).jobMode).toBeNull();
  });
  it("노형·발전소 선택: 옛 기록은 선택 안 함, 기준표에 없는 키는 버린다", () => {
    expect(normalizeProgress({ xp: 10 }).plantFocus).toBeNull();
    expect(normalizeProgress({ plantFocus: { kind: "reactor", key: "opr1000" } }).plantFocus).toEqual({
      kind: "reactor",
      key: "opr1000",
    });
    expect(normalizeProgress({ plantFocus: { kind: "plant", key: "hanbit-2" } }).plantFocus).toEqual({
      kind: "plant",
      key: "hanbit-2",
    });
    expect(normalizeProgress({ plantFocus: { kind: "plant", key: "no-such-plant" } }).plantFocus).toBeNull();
    expect(normalizeProgress({ plantFocus: "opr1000" }).plantFocus).toBeNull();
  });
});

describe("놓친 장면 기록 (배지 진척 근거)", () => {
  const miss = (sceneId: string) => ({ eventId: "e1", scenarioId: "sc1", sceneId, body: "함정" });
  it("처음 완료하면 이번에 놓친 장면을 남긴다", () => {
    const r = applyCompletion(emptyProgress, base);
    expect(r.progress.missedScenes).toEqual(["sc1:s2"]);
  });
  it("다시 풀어 짚으면 빠지고, 새로 놓친 장면은 더하지 않는다", () => {
    const first = applyCompletion(emptyProgress, { ...base, mistakes: [miss("s1"), miss("s2")] }).progress;
    const replay = applyCompletion(first, { ...base, mistakes: [miss("s2"), miss("s3")] }).progress;
    expect(replay.missedScenes).toEqual(["sc1:s2"]);
  });
  it("다른 시나리오 기록은 그대로", () => {
    const p = { ...emptyProgress, missedScenes: ["other:s9"] };
    expect(applyCompletion(p, base).progress.missedScenes).toEqual(["other:s9", "sc1:s2"]);
  });
  it("노트를 지워도 놓친 장면 기록은 남는다", () => {
    const p = applyCompletion(emptyProgress, base).progress;
    expect(removeNote(p, p.notes[0].id).missedScenes).toEqual(["sc1:s2"]);
  });
  it("필드가 없던 예전 기록은 오답 노트로 추정한다", () => {
    const old = { xp: 70, completedScenarios: ["sc1"], notes: [{ id: "sc1:s2", scenarioId: "sc1", sceneId: "s2", kind: "mistake" }] };
    expect(normalizeProgress(old).missedScenes).toEqual(["sc1:s2"]);
    expect(normalizeProgress({ missedScenes: ["a:b", 3] }).missedScenes).toEqual(["a:b"]);
  });
});
