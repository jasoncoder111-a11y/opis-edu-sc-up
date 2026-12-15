import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cardRarity, eventOfTheDay, filterEvents, sortByDateDesc } from "./event";
import { parseIndexCsv } from "./indexCsv";
import generated from "@/generated/events.json";

const events = parseIndexCsv(readFileSync("data/index.csv", "utf8"));

describe("index.csv", () => {
  it("37건을 모두 읽는다", () => {
    expect(events).toHaveLength(37);
    expect(new Set(events.map((e) => e.id)).size).toBe(37);
  });
  it("생성된 events.json이 index.csv와 같다 (npm run gen:events)", () => {
    expect(generated).toEqual(events);
  });
  it("등급·안전문화 플래그를 해석한다", () => {
    const w = events.find((e) => e.id === "2025-09-19_월성2호기")!;
    expect(w.inesGrade).toBe(1);
    expect(w.safetyCultureUpgrade).toBe(true);
    expect(w.files).toHaveLength(2);
  });
});

describe("사건 규칙", () => {
  it("희귀 카드 = 1등급 또는 안전문화 상향", () => {
    expect(cardRarity({ inesGrade: 1, safetyCultureUpgrade: false })).toBe("rare");
    expect(cardRarity({ inesGrade: 0, safetyCultureUpgrade: true })).toBe("rare");
    expect(cardRarity({ inesGrade: 0, safetyCultureUpgrade: false })).toBe("common");
  });
  it("필터가 조건을 모두 적용한다", () => {
    const r = filterEvents(events, { grade1: true, safetyCulture: true });
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((e) => e.inesGrade >= 1 && e.safetyCultureUpgrade)).toBe(true);
    expect(filterEvents(events, { query: "월성2" }).every((e) => e.title.includes("월성2"))).toBe(true);
  });
  it("최신순 정렬", () => {
    const s = sortByDateDesc(events);
    expect(s[0].eventDate >= s[s.length - 1].eventDate).toBe(true);
  });
  it("오늘의 사건은 같은 날짜에 같은 결과", () => {
    expect(eventOfTheDay(events, "2026-12-12")?.id).toBe(eventOfTheDay(events, "2026-12-12")?.id);
    expect(eventOfTheDay([], "2026-12-12")).toBeUndefined();
  });
});
