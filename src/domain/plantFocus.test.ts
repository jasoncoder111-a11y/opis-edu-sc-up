import { describe, expect, it } from "vitest";
import { plantChoices, PLANTS, REACTORS } from "./plant";
import { REACTOR_UNITS, choicesWithEvents, describePlantFocus, focusReactor, normalizePlantFocus } from "./plantFocus";

describe("노형·발전소 선택 검사 (normalizePlantFocus)", () => {
  it("노형 5종과 발전소 선택지 키는 그대로 받는다", () => {
    for (const r of REACTORS) expect(normalizePlantFocus({ kind: "reactor", key: r.key })).toEqual({ kind: "reactor", key: r.key });
    for (const c of plantChoices()) expect(normalizePlantFocus({ kind: "plant", key: c.key })).toEqual({ kind: "plant", key: c.key });
  });
  it("없음·모양이 틀림·모르는 키·종류와 키가 어긋남은 선택 안 함(null)", () => {
    for (const raw of [
      undefined,
      null,
      "wh",
      {},
      { kind: "reactor" },
      { kind: "reactor", key: "pwr" },
      { kind: "plant", key: "wh" },
      { kind: "reactor", key: "hanbit-2" },
      { kind: "unit", key: "한빛2호기" },
      { kind: "plant", key: 3 },
    ]) {
      expect(normalizePlantFocus(raw)).toBeNull();
    }
  });
  it("발전소 표가 바뀌어 키가 없어지면 선택 안 함으로 돌아간다", () => {
    const shrunk = plantChoices(PLANTS.filter((p) => p.id !== "hanbit-2"));
    expect(normalizePlantFocus({ kind: "plant", key: "hanbit-2" }, shrunk)).toBeNull();
  });
  it("영구정지만 남은 발전소는 선택지에 없다", () => {
    expect(normalizePlantFocus({ kind: "plant", key: "wolseong-2" })).toEqual({ kind: "plant", key: "wolseong-2" });
    const shut = PLANTS.map((p) => (p.id === "wolseong-2" ? { ...p, units: p.units.map((u) => ({ ...u, status: "permanent_shutdown" as const })) } : p));
    expect(normalizePlantFocus({ kind: "plant", key: "wolseong-2" }, plantChoices(shut))).toBeNull();
  });
});

describe("선택 표시와 노형", () => {
  it("발전소를 고르면 노형은 그 선택지를 따른다", () => {
    expect(focusReactor({ kind: "plant", key: "hanbit-2" })).toBe("opr1000");
    expect(focusReactor({ kind: "reactor", key: "candu" })).toBe("candu");
    expect(focusReactor(null)).toBeNull();
    expect(describePlantFocus({ kind: "plant", key: "hanul-1" })).toEqual({ label: "한울 1발전소", sub: "프라마톰형" });
    expect(describePlantFocus({ kind: "plant", key: "hanbit-1" })?.sub).toBe("웨스팅하우스형 · 계속운전 대기");
    expect(describePlantFocus({ kind: "reactor", key: "opr1000" })).toEqual({ label: "OPR1000 (한국표준형)", sub: null });
    expect(describePlantFocus(null)).toBeNull();
  });
  it("노형 카드 설명은 노형 5종 모두에 있다", () => {
    for (const r of REACTORS) expect(REACTOR_UNITS[r.key]).toBeTruthy();
  });
});

describe("공개 사건이 있는 발전소 (choicesWithEvents)", () => {
  it("띄어쓰기·옛 이름도 같은 호기로 보고, 없는 발전소는 빠진다", () => {
    const keys = choicesWithEvents(["한빛 2호기", "신고리4호기", "알수없음1호기"]);
    expect(keys.has("hanbit-1")).toBe(true);
    expect(keys.has("saeul-1")).toBe(true);
    expect(keys.has("hanbit-2")).toBe(false);
    expect(keys.size).toBe(2);
  });
});
