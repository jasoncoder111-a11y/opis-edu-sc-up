import { describe, expect, it } from "vitest";
import {
  parseReportDoc,
  REPORTS_RAW_BASE,
  reportDocFile,
  reportFileSegments,
  reportLinks,
  reportRawUrl,
  reportViewerHref,
  withPage,
} from "./reportViewer";

const event = {
  id: "2025-09-19_월성2호기",
  eventDate: "2025-09-19",
  files: ["2025-09-19_월성2호기_등급평가.pdf", "2025-09-19_월성2호기_조사보고서.pdf"],
};

describe("reportViewer", () => {
  it("문서별 파일을 고른다", () => {
    expect(reportDocFile(event.files, "investigation")).toBe("2025-09-19_월성2호기_조사보고서.pdf");
    expect(reportDocFile(event.files, "grade")).toBe("2025-09-19_월성2호기_등급평가.pdf");
    expect(reportDocFile(["메모.txt"], "grade")).toBeNull();
  });
  it("같은 출처 주소와 쪽 이동", () => {
    const href = reportViewerHref(event.id, "investigation");
    expect(href).toBe(`/api/reports/${encodeURIComponent(event.id)}/investigation`);
    expect(withPage(href, 12)).toBe(`${href}#page=12`);
    expect(withPage(href, null)).toBe(href);
    expect(withPage(href, 0)).toBe(href);
  });
  it("저장소 경로 조각", () => {
    expect(reportFileSegments(event, event.files[1])).toEqual(["2025", event.id, event.files[1]]);
  });
  it("원본(raw) 주소는 조각마다 인코딩", () => {
    expect(reportRawUrl(event, event.files[1])).toBe(
      `${REPORTS_RAW_BASE}/2025/${encodeURIComponent(event.id)}/${encodeURIComponent(event.files[1])}`,
    );
    expect(REPORTS_RAW_BASE.startsWith("https://raw.githubusercontent.com/")).toBe(true);
  });
  it("있는 문서만 링크, 사건을 모르면 빈 목록", () => {
    expect(reportLinks(event).map((l) => l.label)).toEqual(["조사보고서", "등급평가"]);
    expect(reportLinks({ id: "x", files: [event.files[0]] }).map((l) => l.doc)).toEqual(["grade"]);
    expect(reportLinks(undefined)).toEqual([]);
  });
  it("문서 값 검사", () => {
    expect(parseReportDoc("grade")).toBe("grade");
    expect(parseReportDoc("../x")).toBeNull();
  });
});
