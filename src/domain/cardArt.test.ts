import { describe, expect, it } from "vitest";
import events from "@/generated/events.json";
import { cardArtSpec, hashString, parseUnit, seededRandom, type CardArtInput } from "./cardArt";
import type { OpisEvent } from "./event";

const base: CardArtInput = {
  id: "2025-09-19_월성2호기",
  unit: "월성2호기",
  eventDate: "2025-09-19",
  inesGrade: 1,
  safetyCultureUpgrade: true,
};

describe("부지·호기 해석", () => {
  it("권역별 팔레트 키와 신규 부지", () => {
    expect(parseUnit("고리2호기")).toMatchObject({ site: "kori", newSite: false, unitNo: 2 });
    expect(parseUnit("신고리1호기")).toMatchObject({ site: "kori", newSite: true, unitNo: 1 });
    expect(parseUnit("새울2호기")).toMatchObject({ site: "kori", newSite: true });
    expect(parseUnit("한빛5호기")).toMatchObject({ site: "hanbit", unitNo: 5 });
    expect(parseUnit("한울6호기")).toMatchObject({ site: "hanul", newSite: false });
    expect(parseUnit("신한울2호기")).toMatchObject({ site: "hanul", newSite: true });
    expect(parseUnit("신월성2호기")).toMatchObject({ site: "wolseong", newSite: true });
  });
  it("월성 1~4호기만 가압중수로", () => {
    expect(parseUnit("월성3호기").reactor).toBe("phwr");
    expect(parseUnit("신월성2호기").reactor).toBe("pwr");
    expect(parseUnit("한빛2호기").reactor).toBe("pwr");
  });
  it("영구정지 월성1호기·여러 호기 공동 사건 이름도 해석된다", () => {
    expect(parseUnit("월성1호기")).toEqual({ site: "wolseong", newSite: false, unitNo: 1, reactor: "phwr" });
    expect(parseUnit("한울1，한울2")).toMatchObject({ site: "hanul", newSite: false, unitNo: 1, reactor: "pwr" });
  });
  it("모르는 이름도 깨지지 않는다", () => {
    expect(parseUnit("미상")).toEqual({ site: "other", newSite: false, unitNo: null, reactor: "pwr" });
  });
});

describe("씨앗", () => {
  it("해시·난수는 결정적", () => {
    expect(hashString("abc")).toBe(hashString("abc"));
    expect(hashString("abc")).not.toBe(hashString("abd"));
    const a = seededRandom(42);
    const b = seededRandom(42);
    const xs = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(xs);
    for (const x of xs) expect(x >= 0 && x < 1).toBe(true);
  });
});

describe("카드 그림 설계값", () => {
  it("같은 사건이면 언제나 같은 그림", () => {
    expect(cardArtSpec(base)).toEqual(cardArtSpec({ ...base }));
  });
  it("메타데이터가 그림에 반영된다", () => {
    const s = cardArtSpec(base);
    expect(s).toMatchObject({ site: "wolseong", reactor: "phwr", unitNo: 2, twin: 1, year: 2025, foil: true, cultureBand: true });
    expect(s.sunX).toBeCloseTo(5 / 9);
    const common = cardArtSpec({ ...base, id: "x", unit: "한빛5호기", inesGrade: 0, safetyCultureUpgrade: false });
    expect(common).toMatchObject({ site: "hanbit", twin: 0, foil: false, cultureBand: false });
  });
  it("값의 범위", () => {
    for (const e of events as OpisEvent[]) {
      const s = cardArtSpec(e);
      expect(s.pattern.step).toBeGreaterThanOrEqual(7);
      expect(s.pattern.step).toBeLessThanOrEqual(11);
      expect(s.wavePhase).toBeGreaterThanOrEqual(0);
      expect(s.wavePhase).toBeLessThanOrEqual(1);
      expect(s.sunX).toBeGreaterThanOrEqual(0);
      expect(s.sunX).toBeLessThanOrEqual(1);
      expect(s.site).not.toBe("other"); // 지금 사건은 모두 알려진 부지
    }
  });
  it("사건들이 서로 충분히 다르게 보인다 (무늬·각도·굴뚝 조합)", () => {
    const keys = new Set(
      (events as OpisEvent[]).map((e) => {
        const s = cardArtSpec(e);
        return `${s.site}|${s.twin}|${s.pattern.kind}|${s.pattern.angle}|${s.stackSide}`;
      }),
    );
    expect(keys.size).toBeGreaterThanOrEqual(30);
  });
});
