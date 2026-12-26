import { describe, expect, it } from "vitest";
import sample from "../../../data/samples/wolseong2-2025-maintenance.json";
import sampleTags from "../../../data/samples/wolseong2-2025-maintenance.cause-tags.json";
import { withSceneCauseTags, type Scenario } from "../scenario";
import { applyDailyAnswer, emptyProgress, normalizeProgress, type Progress } from "../progress";
import { XP_RULES, xpForDailyCard, xpForDailyTotal } from "./xp";
import {
  DAILY_SIZE,
  addDays,
  answerDaily,
  dailyStatus,
  emptyChallenge,
  isCorrectAnswer,
  nextReview,
  normalizeChallenge,
  planDailyCards,
  resolveDailyCard,
  seoulDate,
  toPlanScenario,
  weekStart,
  weeklyProgress,
  weeklyTheme,
  WEEK_THEMES,
  type DailyCard,
  type NoteRef,
} from "./daily";

const wolseong = withSceneCauseTags(sample as Scenario, sampleTags);
const DATE = "2026-12-12"; // 토요일, 테마 주 2026-12-07(월)

function scenario(id: string, eventId: string, lessons: string[], extra: Partial<Scenario> = {}): Scenario {
  return { ...wolseong, id, eventId, lessons, ...extra };
}

function note(sceneId: string, createdAt = "2026-12-01T01:00:00Z", scenarioId = wolseong.id): NoteRef {
  return { id: `${scenarioId}:${sceneId}`, scenarioId, sceneId, kind: "mistake", body: `노트 ${sceneId}`, createdAt };
}

const plan = (over: Partial<Parameters<typeof planDailyCards>[0]> = {}) =>
  planDailyCards({ date: DATE, seed: "u1", scenarios: [wolseong], notes: [], reviews: {}, ...over });

/** 카드의 모든 화면 문구가 원래 콘텐츠 필드에 그대로 있는지 */
function textsOf(card: DailyCard): string[] {
  switch (card.kind) {
    case "scene":
    case "memory":
      return [card.scene.question, ...card.choices.map((c) => c.label)];
    case "chain":
      return card.shuffled;
    case "lesson":
      return card.options;
  }
}

describe("날짜·주간 테마 (Asia/Seoul)", () => {
  it("UTC 15시 이후는 서울 다음 날", () => {
    expect(seoulDate(new Date("2026-12-12T14:59:00Z"))).toBe("2026-12-12");
    expect(seoulDate(new Date("2026-12-12T15:00:00Z"))).toBe("2026-12-13");
  });
  it("주는 월요일에 시작한다", () => {
    expect(weekStart("2026-12-07")).toBe("2026-12-07"); // 월
    expect(weekStart("2026-12-13")).toBe("2026-12-07"); // 일
    expect(weekStart("2026-12-14")).toBe("2026-12-14");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("테마는 기타를 뺀 원인유형을 주마다 돌아가며 쓴다", () => {
    expect(WEEK_THEMES).not.toContain("기타");
    expect(weeklyTheme(DATE)).toEqual({ tag: "확인 수단", label: "확인 수단", start: "2026-12-07" });
    expect(weeklyTheme("2026-12-13").tag).toBe("확인 수단");
    const five = Array.from({ length: 5 }, (_, i) => weeklyTheme(addDays("2026-12-07", i * 7)).tag);
    expect(new Set(five).size).toBe(5);
    expect(weeklyTheme(addDays("2026-12-07", 35)).tag).toBe("확인 수단");
    expect(weeklyTheme("2026-12-14").label).toBe("CAP");
  });
});

describe("카드 고르기", () => {
  it("같은 날·같은 학습자는 항상 같은 카드, 다른 날은 달라질 수 있다", () => {
    expect(plan()).toEqual(plan());
    const days = new Set(Array.from({ length: 7 }, (_, i) => plan({ date: addDays(DATE, i) }).join()));
    expect(days.size).toBeGreaterThan(1);
  });
  it("지금 콘텐츠(예시 1건)로도 3장: 장면 → 원인 사슬 → 장면, 교훈 카드는 다른 사건이 없어 만들지 않는다", () => {
    const ids = plan();
    expect(ids).toHaveLength(DAILY_SIZE);
    const cards = ids.map((id) => resolveDailyCard(id, { scenarios: [wolseong], notes: [] })!);
    expect(cards.map((c) => c.kind)).toEqual(["scene", "chain", "scene"]);
    expect(new Set(ids).size).toBe(3);
  });
  it("이번 주 테마 장면을 먼저 고른다", () => {
    const first = resolveDailyCard(plan()[0], { scenarios: [wolseong], notes: [] })!;
    expect(first.causeTags).toContain(weeklyTheme(DATE).tag);
  });
  it("모든 카드 문구는 콘텐츠 필드 그대로다 (지어내지 않음)", () => {
    const other = scenario("other", "2024-01-02_신한울1호기", ["다른 사건 교훈 A", "다른 사건 교훈 B"]);
    const scenarios = [wolseong, other];
    const source = new Set(
      scenarios.flatMap((s) => [
        ...s.causeChain,
        ...s.lessons,
        ...s.scenes.flatMap((sc) => [sc.question, ...sc.choices.map((c) => c.label)]),
      ]),
    );
    for (let i = 0; i < 14; i++) {
      const notes = [note("s2")];
      const ids = planDailyCards({ date: addDays(DATE, i), seed: "u2", scenarios, notes, reviews: {} });
      for (const id of ids) {
        const card = resolveDailyCard(id, { scenarios, notes })!;
        for (const t of textsOf(card)) expect(source.has(t), t).toBe(true);
      }
    }
  });
  it("원인 사슬은 연속 구간을 정답 순서로 두고, 처음부터 정답 순서로 섞이지 않는다", () => {
    const id = plan().find((x) => x.startsWith("chain|"))!;
    const card = resolveDailyCard(id, { scenarios: [wolseong], notes: [] });
    if (card?.kind !== "chain") throw new Error("chain");
    const start = wolseong.causeChain.indexOf(card.answer[0]);
    expect(card.answer).toEqual(wolseong.causeChain.slice(start, start + card.answer.length));
    expect(card.answer.length).toBeLessThanOrEqual(4);
    expect(card.shuffled).not.toEqual(card.answer);
    expect([...card.shuffled].sort()).toEqual([...card.answer].sort());
    expect(isCorrectAnswer(card, card.answer)).toBe(true);
    expect(isCorrectAnswer(card, card.shuffled)).toBe(false);
  });
  it("교훈 카드: 다른 사건 시나리오의 교훈이 있을 때만, 정답은 그 사건의 교훈", () => {
    const other = scenario("other", "e-other", ["다른 사건 교훈 A"]);
    const sameEvent = scenario("same", wolseong.eventId, ["같은 사건 다른 직무 교훈"]);
    const ids = Array.from({ length: 30 }, (_, i) =>
      planDailyCards({ date: addDays(DATE, i), seed: "x", scenarios: [wolseong, other, sameEvent], notes: [], reviews: {} }),
    ).flat();
    const lessonIds = ids.filter((x) => x.startsWith("lesson|"));
    expect(lessonIds.length).toBeGreaterThan(0);
    for (const id of lessonIds) {
      const card = resolveDailyCard(id, { scenarios: [wolseong, other, sameEvent], notes: [] });
      if (card?.kind !== "lesson") throw new Error("lesson");
      const own = [wolseong, other, sameEvent].find((s) => s.id === card.scenarioId)!;
      expect(own.lessons).toContain(card.answer);
      expect(card.options).toContain(card.answer);
      // 같은 사건 시나리오의 교훈은 오답 선택지로 쓰지 않는다
      const sameEventLessons = [wolseong, sameEvent].flatMap((s) => s.lessons);
      for (const o of card.options.filter((x) => x !== card.answer)) {
        if (own.eventId === wolseong.eventId) expect(sameEventLessons).not.toContain(o);
      }
      expect(isCorrectAnswer(card, card.answer)).toBe(true);
    }
    expect(plan({ scenarios: [wolseong, sameEvent] }).some((x) => x.startsWith("lesson|"))).toBe(false);
  });
  it("복습할 때가 된 오답 노트를 기억 카드로 먼저, 같은 장면은 두 번 묻지 않는다", () => {
    const notes = [note("s3", "2026-12-10T01:00:00Z"), note("s1", "2026-12-02T01:00:00Z")];
    const ids = plan({ notes });
    expect(ids[0]).toBe(`memory|${wolseong.id}|s1`); // 더 오래 기다린 노트
    const scenesAsked = ids.filter((x) => !x.startsWith("chain")).map((x) => x.split("|")[2]);
    expect(new Set(scenesAsked).size).toBe(scenesAsked.length);
    const card = resolveDailyCard(ids[0], { scenarios: [wolseong], notes })!;
    expect(card.kind === "memory" && card.noteBody).toBe("노트 s1");
  });
  it("오늘 쓴 노트·아직 때가 아닌 노트는 기억 카드로 나오지 않는다", () => {
    const fresh = note("s1", "2026-12-12T01:00:00Z");
    expect(plan({ notes: [fresh] }).some((x) => x.startsWith("memory"))).toBe(false);
    expect(plan({ notes: [fresh], date: "2026-12-13" })[0]).toBe(`memory|${wolseong.id}|s1`);
    const later = { [fresh.id]: { stage: 1, due: "2026-12-20" } };
    expect(plan({ notes: [fresh], reviews: later, date: "2026-12-13" }).some((x) => x.startsWith("memory"))).toBe(false);
  });
  it("재료가 모자라면 적게, 없으면 빈 목록", () => {
    const tiny = scenario("tiny", "e1", [], { causeChain: ["a", "b"], scenes: wolseong.scenes.slice(0, 1) });
    expect(plan({ scenarios: [tiny] })).toHaveLength(1);
    expect(plan({ scenarios: [] })).toEqual([]);
  });
  it("콘텐츠가 사라진 카드 id는 null", () => {
    expect(resolveDailyCard("scene|없음|s1", { scenarios: [wolseong], notes: [] })).toBeNull();
    expect(resolveDailyCard(`chain|${wolseong.id}|5|4`, { scenarios: [wolseong], notes: [] })).toBeNull();
    expect(resolveDailyCard("이상한값", { scenarios: [wolseong], notes: [] })).toBeNull();
  });
});

describe("노형·발전소 선택 재정렬 (T3.18)", () => {
  const hanbit = scenario("hanbit", "e-hanbit3", ["한빛 교훈"]);
  const scenarios = [wolseong, hanbit];
  const eventUnits = { [wolseong.eventId]: "월성2호기", "e-hanbit3": "한빛3호기" };
  const days = Array.from({ length: 14 }, (_, i) => addDays(DATE, i));
  const sceneScenarioIds = (ids: string[]) =>
    ids.filter((id) => id.startsWith("scene|")).map((id) => resolveDailyCard(id, { scenarios, notes: [] })!.scenarioId);

  it("선택 안 함이면 기존 결과와 같다", () => {
    for (const date of days) {
      const before = planDailyCards({ date, seed: "u3", scenarios, notes: [], reviews: {} });
      expect(planDailyCards({ date, seed: "u3", scenarios, notes: [], reviews: {}, plantFocus: null, eventUnits })).toEqual(before);
    }
  });
  it("내 노형 장면 카드가 먼저, 카드 구성(종류 순서·장수)은 그대로", () => {
    for (const date of days) {
      const before = planDailyCards({ date, seed: "u3", scenarios, notes: [], reviews: {} });
      const after = planDailyCards({ date, seed: "u3", scenarios, notes: [], reviews: {}, plantFocus: { kind: "reactor", key: "opr1000" }, eventUnits });
      expect(after.map((id) => id.split("|")[0])).toEqual(before.map((id) => id.split("|")[0]));
      expect(sceneScenarioIds(after)[0]).toBe("hanbit");
      const other = planDailyCards({ date, seed: "u3", scenarios, notes: [], reviews: {}, plantFocus: { kind: "plant", key: "wolseong-1" }, eventUnits });
      expect(sceneScenarioIds(other)[0]).toBe(wolseong.id);
      // 같은 날 같은 결과
      expect(planDailyCards({ date, seed: "u3", scenarios, notes: [], reviews: {}, plantFocus: { kind: "reactor", key: "opr1000" }, eventUnits })).toEqual(after);
    }
  });
});

describe("간격 반복", () => {
  it("맞히면 간격이 늘고, 놓치면 1일 뒤부터", () => {
    expect(nextReview(undefined, true, DATE)).toEqual({ stage: 1, due: "2026-12-15" });
    expect(nextReview({ stage: 1, due: DATE }, true, DATE)).toEqual({ stage: 2, due: "2026-12-19" });
    expect(nextReview({ stage: 4, due: DATE }, true, DATE).stage).toBe(4);
    expect(nextReview({ stage: 3, due: DATE }, false, DATE)).toEqual({ stage: 0, due: "2026-12-13" });
  });
});

describe("하루 상태 전이", () => {
  const ids = ["a", "b", "c"];
  const answer = (c = emptyChallenge, cardId = "a", over = {}) =>
    answerDaily(c, { date: DATE, planIds: ids, cardId, correct: true, causeTags: [], ...over });

  it("첫 응답에서 그날 목록을 고정하고 씨앗을 정한다", () => {
    const t = answer(emptyChallenge, "a", { newSeed: "seed-1" });
    expect(t.counted).toBe(true);
    expect(t.challenge.day).toEqual({ date: DATE, cardIds: ids, answers: { a: true } });
    expect(t.challenge.seed).toBe("seed-1");
    expect(answer(t.challenge, "b", { newSeed: "other" }).challenge.seed).toBe("seed-1");
  });
  it("같은 카드를 다시 답하거나 목록에 없는 카드는 세지 않는다", () => {
    const once = answer().challenge;
    expect(answer(once, "a").counted).toBe(false);
    expect(answer(once, "zzz").counted).toBe(false);
  });
  it("세 장을 모두 답하면 완료, 다음 날은 새로 시작", () => {
    let c = answer().challenge;
    c = answer(c, "b").challenge;
    const last = answer(c, "c");
    expect(last.completedNow).toBe(true);
    expect(dailyStatus(last.challenge, DATE, [])).toEqual({ cardIds: ids, done: 3, total: 3, finished: true });
    expect(dailyStatus(last.challenge, "2026-12-13", ["x", "y"])).toEqual({
      cardIds: ["x", "y"],
      done: 0,
      total: 2,
      finished: false,
    });
  });
  it("테마 유형 카드만 주간 진척에 세고, 새 주에는 0부터", () => {
    let c = answer(emptyChallenge, "a", { causeTags: ["확인 수단"] }).challenge;
    c = answer(c, "b", { causeTags: ["CAP"] }).challenge;
    expect(weeklyProgress(c, DATE).answered).toBe(1);
    expect(weeklyProgress(c, "2026-12-14")).toMatchObject({ tag: "CAP", answered: 0 });
  });
  it("기억 카드는 복습 상태를 고친다", () => {
    const c = answer(emptyChallenge, "a", { reviewNoteId: "n1", correct: false }).challenge;
    expect(c.reviews.n1).toEqual({ stage: 0, due: "2026-12-13" });
  });
  it("깨진 저장값을 안전하게 복원", () => {
    expect(normalizeChallenge(undefined)).toEqual(emptyChallenge);
    expect(
      normalizeChallenge({ seed: 3, day: { date: "x" }, week: { start: DATE, answered: "1" }, reviews: { a: {} } }),
    ).toEqual(emptyChallenge);
    const ok = answer(emptyChallenge, "a", { causeTags: ["확인 수단"], reviewNoteId: "n" }).challenge;
    expect(normalizeChallenge(JSON.parse(JSON.stringify(ok)))).toEqual(ok);
  });
});

describe("XP·연속일 (진도 반영)", () => {
  const ids = ["a", "b", "c"];
  const apply = (p: Progress, cardId: string, date = DATE) =>
    applyDailyAnswer(p, { date, planIds: ids, cardId, correct: false, causeTags: [] });

  it("카드마다 +10, 마지막 카드에 완주 보너스 +20, 다시 답하면 0", () => {
    expect(xpForDailyCard({ completesDay: false })).toBe(XP_RULES.dailyCard);
    expect(xpForDailyCard({ completesDay: true })).toBe(XP_RULES.dailyCard + XP_RULES.dailyComplete);
    expect(xpForDailyTotal(3)).toBe(50);
    expect(xpForDailyTotal(0)).toBe(0);
    let p = emptyProgress;
    const gains: number[] = [];
    for (const id of ids) {
      const r = apply(p, id);
      gains.push(r.xpGained);
      p = r.progress;
    }
    expect(gains).toEqual([10, 10, 30]);
    expect(p.xp).toBe(50);
    expect(apply(p, "c").xpGained).toBe(0);
  });
  it("오늘 카드를 모두 마쳐야 연속일에 보통 학습일처럼 센다 (휴식권 규칙 그대로)", () => {
    const start: Progress = { ...emptyProgress, streak: { current: 4, best: 4, lastActive: "2026-12-10", restTokens: 1 } };
    let p = apply(start, "a").progress;
    expect(p.streak.current).toBe(4);
    p = apply(p, "b").progress;
    const r = apply(p, "c");
    expect(r.completedNow).toBe(true);
    expect(r.usedRestToken).toBe(true);
    expect(r.progress.streak).toMatchObject({ current: 5, lastActive: DATE, restTokens: 0 });
  });
  it("진도 스냅샷에 저장했다 읽어도 도전 상태가 남는다", () => {
    const p = apply(emptyProgress, "a").progress;
    expect(normalizeProgress(JSON.parse(JSON.stringify(p))).challenge).toEqual(p.challenge);
    expect(normalizeProgress({ xp: 3 }).challenge).toEqual(emptyChallenge);
  });
});

describe("toPlanScenario (홈에 보내는 재료)", () => {
  const all = [
    wolseong,
    scenario("s2", "E2", ["교훈 가", "교훈 나"]),
    scenario("s3", "E3", ["교훈 다"], { scenes: wolseong.scenes.map((sc, i) => (i === 0 ? { ...sc, choices: sc.choices.slice(0, 1) } : sc)) }),
  ];

  it("본문을 빼도 한 달 동안 원본과 같은 카드를 고른다", () => {
    const slim = all.map(toPlanScenario);
    const notes = [note(wolseong.scenes[0].id)];
    for (let i = 0; i < 31; i++) {
      const over = { date: addDays(DATE, i), notes, seed: `u${i % 3}` };
      expect(plan({ ...over, scenarios: slim })).toEqual(plan({ ...over, scenarios: all }));
    }
  });

  it("장면 본문·선택지 문구·해설을 담지 않는다", () => {
    const text = JSON.stringify(toPlanScenario(wolseong));
    const sc = wolseong.scenes[0];
    for (const s of [sc.narrative, sc.question, sc.choices[0].label, sc.choices[0].outcomeText]) expect(text).not.toContain(s);
  });
});
