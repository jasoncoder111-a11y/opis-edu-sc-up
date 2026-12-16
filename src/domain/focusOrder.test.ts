import { describe, expect, it } from "vitest";
import { eventOfTheDay, type OpisEvent } from "./event";
import { focusMatcher, isMyPlantEvent, pickTodaysEvent, weekDayKind } from "./focusOrder";
import { reactorOf } from "./plant";

function ev(id: string, unit: string): OpisEvent {
  return {
    id,
    opisEventSeqn: Number(id.replace(/\D/g, "")) || 1,
    eventDate: "2025-01-01",
    eventTime: null,
    unit,
    title: `${unit} 사건 ${id}`,
    inesGrade: 0,
    safetyCultureUpgrade: false,
    agendaNo: "",
    files: [],
    failureCause: null,
    status: "published",
  };
}

// 한빛3·4 = 한빛 2발전소(OPR1000), 한울3 = OPR1000 다른 발전소, 월성2·고리2 = 다른 노형
const POOL = [
  ev("e1", "한빛3호기"),
  ev("e2", "한빛4호기"),
  ev("e3", "한울3호기"),
  ev("e4", "월성2호기"),
  ev("e5", "고리2호기"),
  ev("e6", "알수없는1호기"),
];
const MONDAY = "2026-12-14";
const week = (start: string) =>
  Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${start}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });

describe("우선 단계 (focusMatcher)", () => {
  it("선택 안 함이면 null", () => {
    expect(focusMatcher(null)).toBeNull();
  });
  it("노형 선택: 같은 노형 1, 다른 노형·기준표에 없는 호기 2", () => {
    const t = focusMatcher({ kind: "reactor", key: "opr1000" })!;
    expect(POOL.map((e) => t(e.unit))).toEqual([1, 1, 1, 2, 2, 2]);
  });
  it("발전소 선택: 내 발전소 0, 같은 노형 1, 다른 노형 2", () => {
    const t = focusMatcher({ kind: "plant", key: "hanbit-2" })!;
    expect(POOL.map((e) => t(e.unit))).toEqual([0, 0, 1, 2, 2, 2]);
    expect(isMyPlantEvent("한빛 4호기", { kind: "plant", key: "hanbit-2" })).toBe(true);
    expect(isMyPlantEvent("한빛4호기", { kind: "reactor", key: "opr1000" })).toBe(false);
    expect(isMyPlantEvent("한빛4호기", null)).toBe(false);
  });
});

describe("주 안의 날 (weekDayKind)", () => {
  it("월~일 7일 중 다른 노형 2일, 내 발전소 1일, 같은 날짜는 같은 결과", () => {
    for (const start of [MONDAY, "2026-12-21", "2027-01-04", "2026-03-02"]) {
      const kinds = week(start).map(weekDayKind);
      expect(kinds.filter((k) => k === "other")).toHaveLength(2);
      expect(kinds.filter((k) => k === "plant")).toHaveLength(1);
      expect(week(start).map(weekDayKind)).toEqual(kinds);
    }
  });
});

describe("홈 오늘의 사건 (pickTodaysEvent)", () => {
  it("선택 안 함이면 기존 eventOfTheDay와 같다 (회귀)", () => {
    for (const d of [...week(MONDAY), ...week("2027-01-04")]) {
      const p = pickTodaysEvent(POOL, d, null);
      expect(p).toEqual({ event: eventOfTheDay(POOL, d), kind: "default", focusEmpty: false });
    }
  });

  it("노형 선택: 주 5일은 내 노형, 2일은 다른 노형 사건 (\"다른 노형\" 표시)", () => {
    const focus = { kind: "reactor", key: "opr1000" } as const;
    const picks = week(MONDAY).map((d) => pickTodaysEvent(POOL, d, focus));
    expect(picks.filter((p) => p.kind === "other")).toHaveLength(2);
    for (const p of picks) {
      const mine = reactorOf(p.event!.unit) === "opr1000";
      expect(mine).toBe(p.kind !== "other");
    }
    // 같은 날 같은 결과
    expect(week(MONDAY).map((d) => pickTodaysEvent(POOL, d, focus).event?.id)).toEqual(picks.map((p) => p.event?.id));
  });

  it("발전소 선택: 그 주 하루는 내 발전소 사건, 2일은 다른 노형, 나머지는 같은 노형", () => {
    const focus = { kind: "plant", key: "hanbit-2" } as const;
    const picks = week(MONDAY).map((d) => pickTodaysEvent(POOL, d, focus));
    expect(picks.filter((p) => p.kind === "other")).toHaveLength(2);
    const plantDays = picks.filter((p) => p.kind === "plant");
    expect(plantDays).toHaveLength(1);
    expect(["한빛3호기", "한빛4호기"]).toContain(plantDays[0].event!.unit);
    for (const p of picks.filter((x) => x.kind === "focus")) expect(reactorOf(p.event!.unit)).toBe("opr1000");
  });

  it("내 발전소 사건이 없으면 그날도 같은 노형, 다른 노형 사건이 없으면 매일 내 노형", () => {
    const noPlant = pickTodaysEvent(POOL, "2026-12-16", { kind: "plant", key: "hanul-3" });
    expect(noPlant.kind).not.toBe("plant");
    const onlyMine = POOL.filter((e) => reactorOf(e.unit) === "opr1000");
    const kinds = week(MONDAY).map((d) => pickTodaysEvent(onlyMine, d, { kind: "reactor", key: "opr1000" }).kind);
    expect(new Set(kinds)).toEqual(new Set(["focus"]));
  });

  it("후보에 내 노형 사건이 없으면 기존 규칙 + 준비 중 안내", () => {
    const p = pickTodaysEvent(POOL, MONDAY, { kind: "reactor", key: "apr1400" });
    expect(p).toEqual({ event: eventOfTheDay(POOL, MONDAY), kind: "default", focusEmpty: true });
    expect(pickTodaysEvent([], MONDAY, { kind: "reactor", key: "opr1000" }).event).toBeUndefined();
  });
});
