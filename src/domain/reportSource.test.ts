import { describe, expect, it } from "vitest";
import {
  DOCUMENT_URL_TTL_SECONDS,
  documentObjectKey,
  pickReportSource,
  reportSourceApiHref,
  reportSrcFromResponse,
} from "./reportSource";

const REPO = "https://raw.githubusercontent.com/o/r/main/data/reports/2025/a/a_조사보고서.pdf";
const SIGNED = "https://x.supabase.co/storage/v1/object/sign/documents/e1/investigation.pdf?token=t";

describe("documentObjectKey", () => {
  it("사건 id와 종류로 영문 키를 만든다 (마이그레이션 029 정책과 같은 규칙)", () => {
    expect(documentObjectKey("3f2a", "investigation")).toBe("3f2a/investigation.pdf");
    expect(documentObjectKey("3f2a", "grade")).toBe("3f2a/grade.pdf");
  });
});

describe("pickReportSource", () => {
  it("서명 URL이 있으면 버킷에서 연다", () => {
    expect(pickReportSource({ kind: "signed", url: SIGNED }, REPO)).toEqual({ url: SIGNED, from: "storage" });
  });
  it("아직 안 올린 파일은 저장소 원본으로 연다", () => {
    expect(pickReportSource({ kind: "missing" }, REPO)).toEqual({ url: REPO, from: "repo" });
  });
  it("보이지 않는 문서(로그인 안 함·DB에 없음·미게시)도 지금은 저장소 원본으로 연다", () => {
    expect(pickReportSource({ kind: "hidden" }, REPO)).toEqual({ url: REPO, from: "repo" });
  });
  it("로컬 모드(서명기 없음)는 저장소 원본", () => {
    expect(pickReportSource(null, REPO)).toEqual({ url: REPO, from: "repo" });
  });
});

describe("reportSourceApiHref", () => {
  it("사건 폴더를 인코딩한다", () => {
    expect(reportSourceApiHref("2025-09-19_월성2호기", "grade")).toBe(
      `/api/documents/${encodeURIComponent("2025-09-19_월성2호기")}/grade`,
    );
  });
});

describe("reportSrcFromResponse", () => {
  it("https 주소가 오면 그것을 쓴다", () => {
    expect(reportSrcFromResponse({ url: SIGNED, from: "storage" }, REPO)).toBe(SIGNED);
  });
  it("응답 실패·형식 오류·https가 아닌 주소는 저장소 원본", () => {
    for (const body of [null, undefined, "x", {}, { url: 1 }, { url: "javascript:alert(1)" }, { url: "http://x/a.pdf" }]) {
      expect(reportSrcFromResponse(body, REPO)).toBe(REPO);
    }
  });
});

it("서명 URL은 짧게(1시간 미만)", () => {
  expect(DOCUMENT_URL_TTL_SECONDS).toBeGreaterThan(0);
  expect(DOCUMENT_URL_TTL_SECONDS).toBeLessThan(60 * 60);
});
