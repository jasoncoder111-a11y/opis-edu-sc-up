import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyEventCorrections,
  cardRarity,
  eventJobsOf,
  eventOfTheDay,
  filterByJob,
  filterEvents,
  isReportDocument,
  parseReportPage,
  reportDocumentOf,
  reportSourceUrl,
  reportViewerHref,
  sortByDateDesc,
} from "./event";
import { parseIndexCsv } from "./indexCsv";
import { REACTORS } from "./plant";
import generated from "@/generated/events.json";

const csv = readFileSync("data/index.csv", "utf8");
const events = parseIndexCsv(csv);
// 사건 수는 index.csv의 자료 행 수에서 센다: 주 1회 수집(collect.yml)으로 행이 늘어도 테스트를 고치지 않는다
const rowCount = csv.split(/\r?\n/).slice(1).filter((l) => l.trim() !== "").length;

describe("index.csv", () => {
  it("자료 행을 모두 읽는다", () => {
    expect(rowCount).toBeGreaterThanOrEqual(37);
    expect(events).toHaveLength(rowCount);
    expect(new Set(events.map((e) => e.id)).size).toBe(rowCount);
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
  it("고장원인(마지막 열)은 OPIS 목록 원인 칸 표기 그대로다", () => {
    const allowed = ["인적 오류", "기계 결함", "전기 결함", "계측 결함", "외부 영향", "기타"];
    expect(events.every((e) => e.failureCause !== null && allowed.includes(e.failureCause))).toBe(true);
    const [row] = parseIndexCsv("사건발생일,시각,호기,사건명,등급,안전문화결여_등급상향,안건번호,OPIS_eventSeqn,폴더,파일,고장원인\n2026-01-01,,A,T,0 등급,0,,1,F,,\n");
    expect(row.failureCause).toBeNull();
  });
});

describe("사건 규칙", () => {
  it("관리자 보정은 안전문화 값만 덮어쓰고, 서버에 없는 사건도 목록에 남긴다", () => {
    const [a, b] = events;
    const r = applyEventCorrections([a, b], [
      { id: a.id, safetyCultureUpgrade: !a.safetyCultureUpgrade },
      { id: "없는-사건", safetyCultureUpgrade: true },
    ]);
    expect(r).toHaveLength(2);
    expect(r[0]).toEqual({ ...a, safetyCultureUpgrade: !a.safetyCultureUpgrade });
    expect(r[1]).toBe(b);
    expect(applyEventCorrections([a, b], [])).toEqual([a, b]);
  });

  it("희귀 카드 = 1등급 또는 안전문화 상향", () => {
    expect(cardRarity({ inesGrade: 1, safetyCultureUpgrade: false })).toBe("rare");
    expect(cardRarity({ inesGrade: 0, safetyCultureUpgrade: true })).toBe("rare");
    expect(cardRarity({ inesGrade: 0, safetyCultureUpgrade: false })).toBe("common");
  });
  it("필터가 조건을 모두 적용한다", () => {
    const r = filterEvents(events, { grade1: true, safetyCulture: true });
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((e) => e.inesGrade >= 1 && e.safetyCultureUpgrade)).toBe(true);
    expect(filterEvents(events, { query: "월성2" }).every((e) => e.title.includes("월성2") || e.unit.includes("월성2"))).toBe(true);
  });

  describe("노형·발전소 필터 (T3.17)", () => {
    // 2026-08-19까지의 128건 기준으로 센다: 주 1회 수집으로 새 사건이 붙어도 이 기준 건수는 그대로다
    const base = events.filter((e) => e.eventDate <= "2026-08-19");
    it("기준 128건의 노형별 건수, 합은 전체와 같다", () => {
      expect(base).toHaveLength(128);
      const counts = Object.fromEntries(REACTORS.map((r) => [r.key, filterEvents(base, { reactor: r.key }).length]));
      expect(counts).toEqual({ wh: 29, framatome: 15, opr1000: 46, apr1400: 11, candu: 27 });
      expect(REACTORS.reduce((n, r) => n + filterEvents(events, { reactor: r.key }).length, 0)).toBe(events.length);
    });
    it("발전소를 고르면 그 발전소 호기 사건만", () => {
      const r = filterEvents(base, { plant: "wolseong-2" });
      expect(r).toHaveLength(17);
      expect(new Set(r.map((e) => e.unit))).toEqual(new Set(["월성3호기", "월성4호기"]));
      expect(filterEvents(base, { plant: "hanbit-2" })).toHaveLength(5);
    });
    it("나눈 발전소 선택지 키(`<발전소 id>:<호기들>`)면 그 호기만 (T3.18 발전소 드롭다운)", () => {
      expect(filterEvents(base, { plant: "wolseong-2:월성3호기" }).every((e) => e.unit === "월성3호기")).toBe(true);
      expect(filterEvents(base, { plant: "wolseong-2:월성3호기" }).length).toBeGreaterThan(0);
      expect(filterEvents(base, { plant: "wolseong-1:월성3호기" })).toEqual([]);
    });
    it("다른 조건과 함께 적용되고, 맞는 사건이 없으면 빈 목록", () => {
      const r = filterEvents(events, { reactor: "candu", query: "월성2" });
      expect(r.length).toBeGreaterThan(0);
      expect(r.every((e) => e.unit === "월성2호기")).toBe(true);
      expect(filterEvents(events, { reactor: "candu", unit: "한빛1호기" })).toEqual([]);
      expect(filterEvents(events, { plant: "hanbit-1", reactor: "candu" })).toEqual([]);
    });
    it("기준표에 없는 호기 사건은 노형·발전소를 고르면 빠지고, 고르지 않으면 남는다", () => {
      const odd = { ...base[0], id: "x", unit: "없는1호기" };
      expect(filterEvents([odd], { reactor: "wh" })).toEqual([]);
      expect(filterEvents([odd], { plant: "kori-1" })).toEqual([]);
      expect(filterEvents([odd], {})).toEqual([odd]);
    });
  });
  it("최신순 정렬", () => {
    const s = sortByDateDesc(events);
    expect(s[0].eventDate >= s[s.length - 1].eventDate).toBe(true);
  });
  it("오늘의 사건은 같은 날짜에 같은 결과", () => {
    expect(eventOfTheDay(events, "2026-12-12")?.id).toBe(eventOfTheDay(events, "2026-12-12")?.id);
    expect(eventOfTheDay([], "2026-12-12")).toBeUndefined();
  });

  describe("원문 보고서 주소", () => {
    const e = { id: "2025-09-19_월성2호기", eventDate: "2025-09-19" };
    it("원본 PDF는 저장소 raw 주소(연도/폴더/파일, 한글·공백 인코딩)", () => {
      expect(reportSourceUrl(e, "a b.pdf")).toBe(
        "https://raw.githubusercontent.com/jasoncoder111-a11y/opis-edu-sc-up/main/data/reports/2025/2025-09-19_%EC%9B%94%EC%84%B12%ED%98%B8%EA%B8%B0/a%20b.pdf",
      );
    });
    it("앱 안 보고서 보기 주소: 종류와 쪽(2쪽부터만 붙인다)", () => {
      const base = "/events/2025-09-19_%EC%9B%94%EC%84%B12%ED%98%B8%EA%B8%B0/report";
      expect(reportViewerHref(e, "investigation")).toBe(`${base}/investigation`);
      expect(reportViewerHref(e, "grade", 7)).toBe(`${base}/grade?page=7`);
      expect(reportViewerHref(e, "grade", 1)).toBe(`${base}/grade`);
      expect(reportViewerHref(e, "grade", 0)).toBe(`${base}/grade`);
      expect(reportViewerHref(e, "grade", 2.5)).toBe(`${base}/grade`);
    });
    it("파일 이름 → 문서 종류, 쪽 값 읽기", () => {
      expect(reportDocumentOf("2025-09-19_월성2호기_조사보고서.pdf")).toBe("investigation");
      expect(reportDocumentOf("2025-09-19_월성2호기_등급평가.pdf")).toBe("grade");
      expect(isReportDocument("investigation")).toBe(true);
      expect(isReportDocument("grade")).toBe(true);
      expect(isReportDocument("report.pdf")).toBe(false);
      expect(parseReportPage("12")).toBe(12);
      expect(parseReportPage(null)).toBe(1);
      expect(parseReportPage("0")).toBe(1);
      expect(parseReportPage("-3")).toBe(1);
      expect(parseReportPage("abc")).toBe(1);
      expect(parseReportPage("1.5")).toBe(1);
    });
  });
});

describe("내 직무 필터 (T3.4)", () => {
  const evs = [{ id: "A" }, { id: "B" }, { id: "C" }];
  const jobs = eventJobsOf([
    { eventId: "A", jobMode: "maintenance" },
    { eventId: "A", jobMode: "maintenance" },
    { eventId: "A", jobMode: "operator" },
    { eventId: "B", jobMode: "operator" },
  ]);
  it("사건별 직무를 중복 없이 모은다", () => {
    expect(jobs).toEqual({ A: ["maintenance", "operator"], B: ["operator"] });
  });
  it("그 직무 시나리오가 있는 사건만 남기고 순서를 지킨다", () => {
    expect(filterByJob(evs, jobs, "operator").map((e) => e.id)).toEqual(["A", "B"]);
    expect(filterByJob(evs, jobs, "maintenance").map((e) => e.id)).toEqual(["A"]);
  });
  it("그 직무 시나리오가 하나도 없으면 빈 목록", () => {
    expect(filterByJob(evs, jobs, "other")).toEqual([]);
    expect(filterByJob(evs, {}, "operator")).toEqual([]);
  });
});
