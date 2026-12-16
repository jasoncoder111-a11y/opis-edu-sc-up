import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseIndexCsv } from "./indexCsv";
import { PLANTS, REACTORS, plantChoices, reactorOf, resolveUnit, type PlantInfo } from "./plant";

const events = parseIndexCsv(readFileSync("data/index.csv", "utf8"));

describe("발전소 기준표", () => {
  it("index.csv의 모든 호기가 운영 중 호기로 해석된다", () => {
    const missing = [...new Set(events.map((e) => e.unit))].filter(
      (u) => resolveUnit(u)?.unit.status !== "operating",
    );
    expect(missing).toEqual([]);
  });

  it("호기 이름은 표 전체에서 한 번만 나온다 (옛 이름 포함)", () => {
    const names = PLANTS.flatMap((p) => p.units.flatMap((u) => [u.name, ...(u.formerNames ?? [])]));
    expect(new Set(names).size).toBe(names.length);
  });

  it("운영 중 호기 27기, 영구정지 2기", () => {
    const units = PLANTS.flatMap((p) => p.units);
    expect(units.filter((u) => u.status === "operating")).toHaveLength(27);
    expect(units.filter((u) => u.status === "permanent_shutdown").map((u) => u.name)).toEqual(["고리1호기", "월성1호기"]);
  });

  it("운영허가일은 YYYY-MM-DD 형식", () => {
    for (const u of PLANTS.flatMap((p) => p.units)) {
      if (u.licenseDate !== null) expect(u.licenseDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("노형 대응 (12-16 결정: 한빛3·4는 OPR1000)", () => {
    expect(reactorOf("고리2호기")).toBe("wh");
    expect(reactorOf("한빛2호기")).toBe("wh");
    expect(reactorOf("한울1호기")).toBe("framatome");
    expect(reactorOf("한빛3호기")).toBe("opr1000");
    expect(reactorOf("한빛4호기")).toBe("opr1000");
    expect(reactorOf("신월성2호기")).toBe("opr1000");
    expect(reactorOf("새울3호기")).toBe("apr1400");
    expect(reactorOf("신한울1호기")).toBe("apr1400");
    expect(reactorOf("월성4호기")).toBe("candu");
  });

  it("접두어가 겹치는 이름을 구분한다 (신고리 ⊃ 고리, 신한울 ⊃ 한울, 신월성 ⊃ 월성)", () => {
    expect(resolveUnit("신고리1호기")?.plant.id).toBe("kori-3");
    expect(resolveUnit("고리2호기")?.plant.id).toBe("kori-1");
    expect(resolveUnit("신한울2호기")?.plant.id).toBe("shinhanul-1");
    expect(resolveUnit("한울2호기")?.plant.id).toBe("hanul-1");
    expect(resolveUnit("신월성1호기")?.plant.id).toBe("wolseong-3");
    expect(resolveUnit("월성2호기")?.plant.id).toBe("wolseong-1");
  });

  it("띄어쓰기·'원전'·옛 이름도 해석한다", () => {
    expect(resolveUnit("한빛 5호기")?.unit.name).toBe("한빛5호기");
    expect(resolveUnit("고리원전 4호기")?.unit.name).toBe("고리4호기");
    expect(resolveUnit("신고리3호기")?.unit.name).toBe("새울1호기");
    expect(resolveUnit("신고리 5호기")?.unit.name).toBe("새울3호기");
  });

  it("모르는 이름은 null", () => {
    expect(resolveUnit("미상")).toBeNull();
    expect(reactorOf("새울4호기")).toBeNull();
  });

  it("노형 키는 모두 REACTORS에 있다", () => {
    const keys = new Set(REACTORS.map((r) => r.key));
    for (const u of PLANTS.flatMap((p) => p.units)) expect(keys.has(u.reactor)).toBe(true);
  });
});

describe("발전소 선택지", () => {
  it("운영 중 호기가 있는 발전소 15곳이 모두 나온다 (사건 없는 발전소 포함)", () => {
    const choices = plantChoices();
    expect(choices).toHaveLength(15);
    expect(choices.flatMap((c) => c.units)).toHaveLength(27);
    expect(choices.find((c) => c.key === "kori-1")?.units).toEqual(["고리2호기"]);
  });

  it("같은 발전소 안에서 설계가 다를 때만 호기로 나눈다", () => {
    const mixed: PlantInfo = {
      id: "x-1", hq: "kori", label: "가상 1발전소",
      units: [
        { name: "가상2호기", reactor: "wh", loops: 2, capacityMwe: null, licenseDate: null, status: "operating" },
        { name: "가상3호기", reactor: "wh", loops: 3, capacityMwe: null, licenseDate: null, status: "operating" },
        { name: "가상4호기", reactor: "wh", loops: 3, capacityMwe: null, licenseDate: null, status: "operating" },
      ],
    };
    expect(plantChoices([mixed]).map((c) => [c.key, c.label])).toEqual([
      ["x-1:가상2호기", "가상 1발전소 · 2호기"],
      ["x-1:가상3호기,가상4호기", "가상 1발전소 · 3·4호기"],
    ]);
  });

  it("루프를 모르는 호기는 나누는 근거로 쓰지 않는다", () => {
    expect(plantChoices().find((c) => c.plantId === "kori-3")?.key).toBe("kori-3");
  });
});
