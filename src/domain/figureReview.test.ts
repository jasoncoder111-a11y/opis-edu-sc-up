import { describe, expect, it } from "vitest";
import {
  bulkPublishCount,
  clampPage,
  figureActions,
  figureReviewHref,
  figureStatusPatch,
  isFigureReviewed,
  aiCaptionLabel,
  pageCount,
  pageRange,
  parseFigureFilter,
  parseFigureStatus,
  parseUuid,
  totalCount,
} from "./figureReview";

const ID = "10000000-0000-0000-0000-000000000001";

describe("parseFigureFilter", () => {
  it("올바른 값만 받는다", () => {
    expect(parseFigureFilter({ event: ID, status: "review", page: "3" })).toEqual({
      eventId: ID,
      status: "review",
      page: 3,
    });
  });

  it("잘못된 값은 전체·1쪽으로 둔다", () => {
    expect(parseFigureFilter({ event: "1; drop", status: "hidden", page: "-2" })).toEqual({
      eventId: null,
      status: null,
      page: 1,
    });
    expect(parseFigureFilter({})).toEqual({ eventId: null, status: null, page: 1 });
    expect(parseFigureFilter({ page: "abc" }).page).toBe(1);
  });

  it("같은 이름이 여러 번 오면 첫 값을 쓴다", () => {
    expect(parseFigureFilter({ status: ["published", "draft"] }).status).toBe("published");
  });
});

describe("parseUuid / parseFigureStatus", () => {
  it("uuid는 소문자로 정리하고 형식이 아니면 null", () => {
    expect(parseUuid(` ${ID.toUpperCase()} `)).toBe(ID);
    expect(parseUuid("not-a-uuid")).toBeNull();
    expect(parseUuid(1)).toBeNull();
  });

  it("DB 상태 값만 받는다", () => {
    expect(parseFigureStatus("draft")).toBe("draft");
    expect(parseFigureStatus("Published")).toBeNull();
    expect(parseFigureStatus(null)).toBeNull();
  });
});

describe("figureReviewHref", () => {
  it("기본값은 생략하고 필터를 주소로 만든다", () => {
    expect(figureReviewHref({ eventId: null, status: null, page: 1 })).toBe("/admin/figures");
    expect(figureReviewHref({ eventId: ID, status: "draft", page: 2 })).toBe(
      `/admin/figures?event=${ID}&status=draft&page=2`,
    );
  });

  it("주소를 다시 읽으면 같은 필터가 된다", () => {
    const filter = { eventId: ID, status: "published" as const, page: 4 };
    const query = Object.fromEntries(new URLSearchParams(figureReviewHref(filter).split("?")[1]));
    expect(parseFigureFilter(query)).toEqual(filter);
  });
});

describe("쪽 나누기", () => {
  it("전체 개수로 쪽 수를 센다 (0개도 1쪽)", () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(24)).toBe(1);
    expect(pageCount(25)).toBe(2);
    expect(pageCount(390)).toBe(17);
  });

  it("범위를 넘는 쪽은 맞춘다", () => {
    expect(clampPage(99, 30)).toBe(2);
    expect(clampPage(0, 30)).toBe(1);
  });

  it("Supabase range 구간을 만든다", () => {
    expect(pageRange(1)).toEqual({ from: 0, to: 23 });
    expect(pageRange(3, 10)).toEqual({ from: 20, to: 29 });
  });
});

describe("figureActions", () => {
  it("현재 상태를 뺀 나머지 상태로 바꿀 수 있다", () => {
    expect(figureActions("draft")).toEqual(["published", "review"]);
    expect(figureActions("published")).toEqual(["review", "draft"]);
    expect(figureActions("review")).toEqual(["published", "draft"]);
  });

  it("게시됐지만 검수 전이면 게시를 다시 눌러 검수를 마칠 수 있다", () => {
    expect(figureActions("published", false)).toEqual(["published", "review", "draft"]);
    expect(figureActions("published", true)).toEqual(["review", "draft"]);
    expect(figureActions("draft", false)).toEqual(["published", "review"]);
  });
});

describe("figureStatusPatch", () => {
  it("게시하면 검수 통과(qa_status=passed)도 함께 기록한다", () => {
    expect(figureStatusPatch("published")).toEqual({ status: "published", qa_status: "passed" });
  });

  it("초안·보류로 되돌릴 때는 qa_status를 건드리지 않는다", () => {
    expect(figureStatusPatch("review")).toEqual({ status: "review" });
    expect(figureStatusPatch("draft")).toEqual({ status: "draft" });
    expect(figureStatusPatch("draft")).not.toHaveProperty("qa_status");
  });

  it("게시 결과는 학습자 화면 기준으로 검수 완료가 된다", () => {
    const patch = figureStatusPatch("published");
    expect(isFigureReviewed(patch.status, patch.qa_status ?? null)).toBe(true);
  });
});

describe("isFigureReviewed", () => {
  it("게시 + 검수 통과일 때만 참", () => {
    expect(isFigureReviewed("published", "passed")).toBe(true);
    expect(isFigureReviewed("published", "pending")).toBe(false);
    expect(isFigureReviewed("published", null)).toBe(false);
    expect(isFigureReviewed("review", "passed")).toBe(false);
  });
});

describe("totalCount", () => {
  it("상태별 개수를 더한다", () => {
    expect(totalCount({ draft: 390, review: 2, published: 8 })).toBe(400);
  });
});

describe("bulkPublishCount", () => {
  it("초안·보류와 게시됐지만 검수 전인 그림을 더한다", () => {
    expect(bulkPublishCount({ draft: 3, review: 2, published: 8 }, 5)).toBe(10);
    expect(bulkPublishCount({ draft: 0, review: 0, published: 8 }, 0)).toBe(0);
    expect(bulkPublishCount({ draft: 1, review: 0, published: 0 }, -1)).toBe(1);
  });
});

describe("aiCaptionLabel", () => {
  it("게시·검수 전에는 검수 전, 게시 후에는 관리자 게시", () => {
    expect(aiCaptionLabel("draft", false)).toBe("AI 생성 · 검수 전");
    expect(aiCaptionLabel("published", false)).toBe("AI 생성 · 검수 전");
    expect(aiCaptionLabel("published", true)).toBe("AI 생성 · 관리자 게시");
  });
});
