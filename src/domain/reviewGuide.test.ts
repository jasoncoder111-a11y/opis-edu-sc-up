import { describe, expect, it } from "vitest";
import {
  ADMIN_GUIDE_SEEN_KEY,
  checklistFor,
  FLOW_STEPS,
  readAdminGuideSeen,
  SCENARIO_CHECKLIST,
  STRUCTURE_CHECKLIST,
  writeAdminGuideSeen,
} from "./reviewGuide";
import { REVIEW_BLAME_WORDS } from "./contentEdit";

const allText = [...SCENARIO_CHECKLIST, ...STRUCTURE_CHECKLIST].flatMap((i) => [i.text, i.hint]).concat(FLOW_STEPS.flatMap((s) => [s.title, s.text]));

describe("검수 안내 문구", () => {
  it("id가 목록 안에서 겹치지 않는다", () => {
    for (const list of [SCENARIO_CHECKLIST, STRUCTURE_CHECKLIST, FLOW_STEPS]) {
      expect(new Set(list.map((i) => i.id)).size).toBe(list.length);
    }
  });
  it("시나리오 체크리스트에 G6 네 가지(인용·사후정보·비난·직무)가 있다", () => {
    const ids = SCENARIO_CHECKLIST.map((i) => i.id);
    expect(ids).toEqual(expect.arrayContaining(["citation", "hindsight", "tone", "role"]));
  });
  it("운영 방침(AI 교차 검수 통과만 게시, 사람 확인 필요는 보류, 전문가 미검수 표시)과 맞는다", () => {
    const policy = SCENARIO_CHECKLIST.find((i) => i.id === "policy")!;
    expect(policy.hint).toContain("사람 확인 필요");
    expect(policy.hint).toContain("AI 교차 검수 · 전문가 미검수");
    expect(FLOW_STEPS.find((s) => s.id === "publish")!.text).toContain("AI 교차 검수");
    expect(FLOW_STEPS.find((s) => s.id === "reject")!.text).toContain("사람 확인 필요");
  });
  it("사건 분석은 반려가 없고 사람 검수로 표시된다는 점을 따로 알린다", () => {
    const t = FLOW_STEPS.find((s) => s.id === "structure")!.text;
    expect(t).toContain("반려가 없어요");
    expect(t).toContain("사람 검수");
  });
  it("비난형 단어와 전문가 검수 완료로 읽히는 문구가 없다", () => {
    for (const t of allText) {
      for (const w of REVIEW_BLAME_WORDS) expect(t).not.toContain(w);
      expect(t).not.toContain("전문가 검수 완료");
    }
  });
  it("종류별로 맞는 목록을 돌려준다", () => {
    expect(checklistFor("scenario")).toBe(SCENARIO_CHECKLIST);
    expect(checklistFor("structure")).toBe(STRUCTURE_CHECKLIST);
  });
});

describe("관리자 안내 본 기록", () => {
  const fake = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  it("처음엔 안 본 것으로 보고, 기록하면 본 것으로 본다", () => {
    const s = fake();
    expect(readAdminGuideSeen(s)).toBe(false);
    writeAdminGuideSeen(s);
    expect(s.getItem(ADMIN_GUIDE_SEEN_KEY)).toBe("1");
    expect(readAdminGuideSeen(s)).toBe(true);
  });
  it("저장소가 없거나 막혀도 죽지 않는다", () => {
    expect(readAdminGuideSeen(null)).toBe(false);
    expect(() => writeAdminGuideSeen(null)).not.toThrow();
    const broken = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(readAdminGuideSeen(broken)).toBe(false);
    expect(() => writeAdminGuideSeen(broken)).not.toThrow();
  });
});
