import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseIndexCsv } from "./indexCsv";
import {
  PLANTS, REACTORS, isSelectableStatus, parseUnitName, plantChoices, reactorOf, resolveUnit, unitStatusLabel, type PlantInfo,
} from "./plant";

const events = parseIndexCsv(readFileSync("data/index.csv", "utf8"));

describe("발전소 기준표", () => {
  it("index.csv의 모든 호기(128건)가 기준표 호기로 해석되고, 선택지가 아닌 호기는 영구정지 월성1·고리1호기뿐", () => {
    expect(events).toHaveLength(128);
    const units = [...new Set(events.map((e) => e.unit))];
    expect(units.filter((u) => !resolveUnit(u))).toEqual([]);
    const notSelectable = units.filter((u) => !isSelectableStatus(resolveUnit(u)!.unit.status));
    expect([...notSelectable].sort()).toEqual(["고리1호기", "월성1호기"]);
    expect(new Set(units.map((u) => resolveUnit(u)!.unit.name)).size).toBe(29);
  });

  it("여러 호기 공동 사건(수집기가 쉼표를 전각으로 바꾼 이름)은 첫 호기로 해석한다", () => {
    expect(resolveUnit("한울1，한울2")?.unit.name).toBe("한울1호기");
    expect(resolveUnit("한빛3，한빛4")?.plant.id).toBe("hanbit-2");
    expect(resolveUnit("고리3，4호기")?.unit.name).toBe("고리3호기");
    expect(reactorOf("한울1，한울2")).toBe("framatome");
    expect(parseUnitName("한빛3，한빛4")).toEqual({ hq: "hanbit", newSite: false, unitNo: 3, reactor: "opr1000" });
  });

  it("영구정지 월성1호기도 해석은 된다 (선택지에는 없음)", () => {
    const r = resolveUnit("월성1호기");
    expect(r?.plant.id).toBe("wolseong-1");
    expect(r && isSelectableStatus(r.unit.status)).toBe(false);
    expect(plantChoices().some((c) => c.units.includes("월성1호기"))).toBe(false);
  });

  it("호기 이름은 표 전체에서 한 번만 나온다 (옛 이름 포함)", () => {
    const names = PLANTS.flatMap((p) => p.units.flatMap((u) => [u.name, ...(u.formerNames ?? [])]));
    expect(new Set(names).size).toBe(names.length);
  });

  it("상태: 운영 21 · 계속운전 대기 5 · 가동 예정 1 · 영구정지 2 (12-16 K3·K6)", () => {
    const units = PLANTS.flatMap((p) => p.units);
    const names = (s: string) => units.filter((u) => u.status === s).map((u) => u.name);
    expect(names("operating")).toHaveLength(21);
    expect(names("continued_operation_pending")).toEqual(["고리3호기", "고리4호기", "한빛1호기", "한빛2호기", "월성2호기"]);
    expect(names("planned")).toEqual(["새울3호기"]);
    expect(names("permanent_shutdown")).toEqual(["고리1호기", "월성1호기"]);
  });

  it("상태 라벨", () => {
    expect(unitStatusLabel("operating")).toBe("운영");
    expect(unitStatusLabel("continued_operation_pending")).toBe("계속운전 대기");
    expect(unitStatusLabel("planned")).toBe("가동 예정");
    expect(unitStatusLabel("permanent_shutdown")).toBe("영구정지");
    expect(isSelectableStatus("permanent_shutdown")).toBe(false);
    expect(isSelectableStatus("continued_operation_pending")).toBe(true);
  });

  it("고리 1발전소 = 고리1·2호기, 고리 2발전소 = 고리3·4호기 (12-16 K1)", () => {
    expect(PLANTS.find((p) => p.id === "kori-1")?.units.map((u) => u.name)).toEqual(["고리1호기", "고리2호기"]);
    expect(PLANTS.find((p) => p.id === "kori-2")?.units.map((u) => u.name)).toEqual(["고리3호기", "고리4호기"]);
  });

  it("운영허가일은 OPIS 운영 현황 값 (12-16 K4·K5)", () => {
    const date = (n: string) => resolveUnit(n)?.unit.licenseDate;
    expect(date("고리4호기")).toBe("1985-08-07");
    expect(date("신고리2호기")).toBe("2011-12-02");
    expect(date("한울3호기")).toBe("1997-11-08");
    expect(date("신월성1호기")).toBe("2011-12-02");
    expect(date("한빛3호기")).toBe("1994-09-09");
    expect(date("한울1호기")).toBe("1987-12-23");
    expect(date("한울6호기")).toBe("2004-11-12");
    expect(date("월성4호기")).toBe("1999-02-08");
  });

  it("운영·대기·예정 호기는 운영허가일이 모두 있다", () => {
    const missing = PLANTS.flatMap((p) => p.units).filter((u) => isSelectableStatus(u.status) && !u.licenseDate);
    expect(missing).toEqual([]);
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
    expect(resolveUnit("새울1호기")?.plant.id).toBe("saeul-1");
    expect(resolveUnit("신고리3호기")?.plant.id).toBe("saeul-1");
    expect(resolveUnit("신고리 5호기")?.unit.name).toBe("새울3호기");
  });

  it("호기 이름을 본부·번호로 나눈다 (기준표에 없는 이름도)", () => {
    expect(parseUnitName("새울4호기")).toEqual({ hq: "saeul", newSite: true, unitNo: 4, reactor: null });
    expect(parseUnitName("한빛 5호기")).toEqual({ hq: "hanbit", newSite: false, unitNo: 5, reactor: "opr1000" });
    expect(parseUnitName("월성3호기").reactor).toBe("candu");
    expect(parseUnitName("미상")).toEqual({ hq: null, newSite: false, unitNo: null, reactor: null });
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
  it("영구정지만 빼고 발전소 15곳이 모두 나온다 (사건 없는 발전소 포함)", () => {
    const choices = plantChoices();
    expect(choices).toHaveLength(15);
    expect(choices.flatMap((c) => c.units)).toHaveLength(27);
    expect(choices.find((c) => c.key === "kori-1")).toMatchObject({ label: "고리 1발전소", units: ["고리2호기"] });
    expect(choices.find((c) => c.key === "wolseong-1")?.units).toEqual(["월성2호기"]);
  });

  it("운영 중이 아닌 호기가 있으면 상태 라벨을 붙인다", () => {
    const label = (key: string) => plantChoices().find((c) => c.key === key)?.statusLabel;
    expect(label("kori-1")).toBeUndefined();
    expect(label("kori-2")).toBe("계속운전 대기");
    expect(label("hanbit-1")).toBe("계속운전 대기");
    expect(label("wolseong-1")).toBe("계속운전 대기");
    expect(label("saeul-2")).toBe("가동 예정");
    expect(plantChoices().filter((c) => c.statusLabel).map((c) => c.key)).toEqual(["kori-2", "saeul-2", "hanbit-1", "wolseong-1"]);
    const mixed: PlantInfo = {
      id: "x-2", hq: "kori", label: "가상 2발전소",
      units: [
        { name: "가상1호기", reactor: "wh", loops: 3, capacityMwe: null, licenseDate: null, status: "continued_operation_pending" },
        { name: "가상2호기", reactor: "wh", loops: 3, capacityMwe: null, licenseDate: null, status: "operating" },
      ],
    };
    expect(plantChoices([mixed])[0].statusLabel).toBe("1호기 계속운전 대기");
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
    const x: PlantInfo = {
      id: "x-3", hq: "kori", label: "가상 3발전소",
      units: [
        { name: "가상5호기", reactor: "opr1000", loops: 2, capacityMwe: null, licenseDate: null, status: "operating" },
        { name: "가상6호기", reactor: "opr1000", loops: null, capacityMwe: null, licenseDate: null, status: "operating" },
      ],
    };
    expect(plantChoices([x]).map((c) => c.key)).toEqual(["x-3"]);
  });
});
