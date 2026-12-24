import { describe, expect, it } from "vitest";
import { CHECKLIST_STEPS, MAX_TIPS_PER_SCREEN, TIP_SCREENS } from "@/domain/guide";
import { CHECKLIST_COPY, GUIDE_TIPS } from "./steps";

describe("첫 방문 말풍선 문구 (09 5절)", () => {
  it("화면 6곳 모두 1~3개", () => {
    for (const screen of TIP_SCREENS) {
      expect(GUIDE_TIPS[screen].length).toBeGreaterThanOrEqual(1);
      expect(GUIDE_TIPS[screen].length).toBeLessThanOrEqual(MAX_TIPS_PER_SCREEN);
    }
  });
  it("한 말풍선 한 문장, 비난·압박·손실 문구 없음", () => {
    for (const tip of Object.values(GUIDE_TIPS).flat()) {
      // 문장 끝 말고는 마침표·물음표·느낌표가 없다
      expect(tip.text.slice(0, -1)).not.toMatch(/[.?!](\s|$)/);
      expect(tip.text).not.toMatch(/실수|잘못|틀렸|놓치면|안 하면|마감|잃/);
    }
  });
  it("같은 화면에서 같은 요소를 두 번 가리키지 않는다", () => {
    for (const screen of TIP_SCREENS) {
      const targets = GUIDE_TIPS[screen].map((t) => t.target);
      expect(new Set(targets).size).toBe(targets.length);
    }
  });
});

describe("처음 5단계 문구 (09 G3)", () => {
  it("다섯 단계 모두 이름과 갈 곳이 있다", () => {
    expect(CHECKLIST_STEPS).toHaveLength(5);
    for (const step of CHECKLIST_STEPS) {
      expect(CHECKLIST_COPY[step].label).not.toBe("");
      expect(CHECKLIST_COPY[step].href).toMatch(/^\//);
    }
  });
});
