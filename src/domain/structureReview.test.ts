import { describe, expect, it } from "vitest";
import { parseStructureAction, structureReviewHref, structureTransition, tallyByEvent } from "./structureReview";

describe("구조화 검수 규칙", () => {
  it("사건별로 게시 전·게시 행을 센다", () => {
    const m = tallyByEvent([
      { event_id: "e1", status: "review" },
      { event_id: "e1", status: "draft" },
      { event_id: "e1", status: "published" },
      { event_id: "e2", status: "published" },
      { event_id: 3, status: "review" },
      null,
    ]);
    expect(m.get("e1")).toEqual({ pending: 2, published: 1 });
    expect(m.get("e2")).toEqual({ pending: 0, published: 1 });
    expect(m.size).toBe(2);
  });
  it("액션은 게시·내리기만", () => {
    expect(parseStructureAction("publish")).toBe("publish");
    expect(parseStructureAction("unpublish")).toBe("unpublish");
    expect(parseStructureAction("delete")).toBeNull();
    expect(parseStructureAction(null)).toBeNull();
  });
  it("게시는 게시 전 행을, 내리기는 게시 행을 검수 대기로", () => {
    expect(structureTransition("publish")).toEqual({ from: ["draft", "review"], to: "published", decision: "approve" });
    expect(structureTransition("unpublish")).toEqual({ from: ["published"], to: "review", decision: "unpublish" });
  });
  it("주소", () => {
    expect(structureReviewHref()).toBe("/admin/structure");
    expect(structureReviewHref("a b")).toBe("/admin/structure?event=a%20b");
  });
});
