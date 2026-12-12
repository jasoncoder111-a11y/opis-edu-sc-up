import { describe, expect, it } from "vitest";
import sample from "../../../data/samples/wolseong2-2025-maintenance.json";
import sampleTags from "../../../data/samples/wolseong2-2025-maintenance.cause-tags.json";
import { withSceneCauseTags, type Scenario } from "../scenario";
import { toTaggedScenarios, type TaggedScenario } from "./badges";
import { decisionProfile, percent, profileSummary, type ProfileAxis } from "./profile";

const tagged = toTaggedScenarios([withSceneCauseTags(sample as Scenario, sampleTags)]);
const id = tagged[0].id;

describe("판단 성향 계산", () => {
  it("축은 배지 5종 순서, 기타는 없다", () => {
    const axes = decisionProfile({ completedScenarios: [], missedScenes: [] }, tagged);
    expect(axes.map((a) => a.label)).toEqual(["절차 준수", "OE 활용", "비상조치", "확인 수단", "CAP"]);
    expect(axes.map((a) => a.causeTag)).not.toContain("기타");
  });

  it("푼 장면이 없으면 0이 아니라 데이터 없음(null)", () => {
    const axes = decisionProfile({ completedScenarios: [], missedScenes: [] }, tagged);
    for (const a of axes) expect(a).toMatchObject({ answered: 0, best: 0, ratio: null });
  });

  it("예시 시나리오: s1(확인 수단)만 놓침", () => {
    const axes = decisionProfile({ completedScenarios: [id], missedScenes: [`${id}:s1`] }, tagged);
    const by = Object.fromEntries(axes.map((a) => [a.label, a]));
    expect(by["확인 수단"]).toMatchObject({ answered: 2, best: 1, ratio: 0.5 });
    expect(by["비상조치"]).toMatchObject({ answered: 2, best: 2, ratio: 1 });
    expect(by["절차 준수"]).toMatchObject({ answered: 1, best: 1, ratio: 1 });
    expect(by["OE 활용"].ratio).toBeNull();
    expect(by["CAP"].ratio).toBeNull();
  });

  it("완료하지 않은 시나리오의 장면은 세지 않는다", () => {
    const axes = decisionProfile({ completedScenarios: ["other"], missedScenes: [] }, tagged);
    expect(axes.every((a) => a.ratio === null)).toBe(true);
  });

  it("한 장면에 같은 태그가 겹쳐도 한 번만 센다", () => {
    const dup: TaggedScenario[] = [{ id: "d", scenes: [{ id: "x", causeTags: ["CAP", "CAP"] }] }];
    const cap = decisionProfile({ completedScenarios: ["d"], missedScenes: [] }, dup).find((a) => a.label === "CAP");
    expect(cap).toMatchObject({ answered: 1, best: 1, ratio: 1 });
  });

  it("백분율은 반올림", () => {
    expect(percent(2 / 3)).toBe(67);
    expect(percent(0)).toBe(0);
  });
});

function axis(label: string, answered: number, best: number): ProfileAxis {
  return { causeTag: "기타", label, answered, best, ratio: answered ? best / answered : null };
}

describe("성향 요약 문장", () => {
  it("기록이 없으면 안내만", () => {
    const s = profileSummary([axis("A", 0, 0), axis("B", 0, 0)]);
    expect(s.strongest).toBeNull();
    expect(s.caption).toContain("시나리오를 풀면");
  });

  it("강점과 다음 연습 유형 (같은 비율이면 장면이 많은 쪽이 강점)", () => {
    const s = profileSummary([axis("절차 준수", 1, 1), axis("OE 활용", 0, 0), axis("비상조치", 2, 2), axis("확인 수단", 2, 1)]);
    expect(s.strongest?.label).toBe("비상조치");
    expect(s.suggested?.label).toBe("확인 수단");
    expect(s.caption).toBe("비상조치 판단을 가장 잘 짚고 있어요. 다음엔 확인 수단 장면을 더 연습해 보면 좋아요.");
  });

  it("낮은 축이 없으면 아직 안 푼 유형을 권한다", () => {
    const s = profileSummary([axis("A", 1, 1), axis("B", 0, 0)]);
    expect(s.suggested?.label).toBe("B");
    expect(s.caption).toContain("B 장면도 풀어 보면");
  });

  it("모두 같으면 고르게 짚었다고 말한다", () => {
    expect(profileSummary([axis("A", 1, 1), axis("B", 2, 2)]).caption).toContain("고르게");
  });

  it("짚은 장면이 아직 없어도 비난하지 않는다", () => {
    const s = profileSummary([axis("A", 2, 0), axis("B", 0, 0)]);
    expect(s.caption).toContain("다시 풀면");
    for (const w of ["틀렸", "실수", "부족", "못했", "실패"]) expect(s.caption).not.toContain(w);
  });
});
