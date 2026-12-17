import { describe, expect, it } from "vitest";
import { isReportSettled, normalizeReportReason, REPORT_REASON_MAX } from "./contentReport";

describe("신고 글 정리", () => {
  it("앞뒤 공백을 빼고 빈 글은 null", () => {
    expect(normalizeReportReason("  시각이 달라요\n")).toBe("시각이 달라요");
    expect(normalizeReportReason(" \n ")).toBeNull();
  });
  it("글이 아니면 null (서버 함수 입력은 믿지 않는다)", () => {
    expect(normalizeReportReason({ a: 1 })).toBeNull();
    expect(normalizeReportReason(undefined)).toBeNull();
  });
  it("길이를 DB 한도로 자른다", () => {
    expect(normalizeReportReason("가".repeat(REPORT_REASON_MAX + 5))).toHaveLength(REPORT_REASON_MAX);
  });
});

it("저장·중복만 끝난 신고이고, 실패하면 다시 보낼 수 있다", () => {
  expect((["saved", "duplicate", "limit", "signedOut", "failed"] as const).filter(isReportSettled)).toEqual(["saved", "duplicate"]);
});
