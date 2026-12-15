import { describe, expect, it } from "vitest";
import {
  eventAdminHref,
  eventStatusActions,
  eventStatusNotice,
  parseCauseTags,
  parseEventAdminFilter,
  parseEventStatus,
  parseFlag,
} from "./eventAdmin";

const ID = "10000000-0000-0000-0000-000000000001";

describe("parseEventAdminFilter", () => {
  it("상태·등급·사건 id를 읽는다", () => {
    expect(parseEventAdminFilter({ status: "review", grade: "1", id: ID.toUpperCase() })).toEqual({ status: "review", grade: 1, id: ID });
  });
  it("등급 0도 필터다", () => {
    expect(parseEventAdminFilter({ grade: "0" }).grade).toBe(0);
  });
  it("잘못된 값은 버린다", () => {
    expect(parseEventAdminFilter({ status: "hidden", grade: "8", id: "x" })).toEqual({ status: null, grade: null, id: null });
    expect(parseEventAdminFilter({ grade: "1.5" }).grade).toBeNull();
    expect(parseEventAdminFilter({ grade: "" }).grade).toBeNull();
    expect(parseEventAdminFilter({ grade: "-1" }).grade).toBeNull();
  });
  it("배열이면 첫 값", () => {
    expect(parseEventAdminFilter({ status: ["published", "draft"] }).status).toBe("published");
  });
});

describe("eventAdminHref", () => {
  it("기본값은 생략", () => {
    expect(eventAdminHref({})).toBe("/admin/events");
    expect(eventAdminHref({ status: null, grade: null, id: null })).toBe("/admin/events");
  });
  it("등급 0도 주소에 남긴다", () => {
    expect(eventAdminHref({ status: "draft", grade: 0 })).toBe("/admin/events?status=draft&grade=0");
  });
  it("상세 주소", () => {
    expect(eventAdminHref({ id: ID })).toBe(`/admin/events?id=${ID}`);
  });
});

describe("parseEventStatus", () => {
  it("DB 제약 값만", () => {
    expect(parseEventStatus("published")).toBe("published");
    expect(parseEventStatus("hidden")).toBeNull();
    expect(parseEventStatus(null)).toBeNull();
  });
});

describe("eventStatusActions", () => {
  it("현재 상태를 뺀 나머지 (게시 → 검토 중 → 초안 순)", () => {
    expect(eventStatusActions("draft")).toEqual(["published", "review"]);
    expect(eventStatusActions("published")).toEqual(["review", "draft"]);
    expect(eventStatusActions("review")).toEqual(["published", "draft"]);
  });
});

describe("eventStatusNotice", () => {
  it("게시는 학습자에게 보이기 시작한다고 알린다", () => {
    expect(eventStatusNotice("draft", "published")).toContain("보이기 시작");
  });
  it("게시 내리기는 학습자 영향과 캐시 비움을 알린다", () => {
    const n = eventStatusNotice("published", "draft");
    expect(n).toContain("사라지");
    expect(n).toContain("캐시");
  });
  it("게시 전끼리는 학습자 영향 없음", () => {
    expect(eventStatusNotice("draft", "review")).toContain("달라지지 않아요");
  });
});

describe("parseCauseTags", () => {
  it("정해진 순서로, 중복 없이", () => {
    expect(parseCauseTags(["CAP", "절차 준수", "CAP"])).toEqual(["절차 준수", "CAP"]);
  });
  it("모르는 값이 섞이면 거절", () => {
    expect(parseCauseTags(["절차 준수", "인적 오류"])).toBeNull();
    expect(parseCauseTags([1])).toBeNull();
  });
  it("비어 있으면 거절 (원인마다 1개 이상)", () => {
    expect(parseCauseTags([])).toBeNull();
  });
});

describe("parseFlag", () => {
  it("true/false 문자열만", () => {
    expect(parseFlag("true")).toBe(true);
    expect(parseFlag("false")).toBe(false);
    expect(parseFlag("on")).toBeNull();
    expect(parseFlag(null)).toBeNull();
  });
});
