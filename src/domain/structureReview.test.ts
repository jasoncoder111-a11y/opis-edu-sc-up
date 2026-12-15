import { describe, expect, it } from "vitest";
import { parseStructureAction, structureEditRows, structureReviewHref, tallyByEvent } from "./structureReview";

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
  it("주소", () => {
    expect(structureReviewHref()).toBe("/admin/structure");
    expect(structureReviewHref("a b")).toBe("/admin/structure?event=a%20b");
  });
});

describe("structureEditRows", () => {
  it("표 순서·표 안 순서대로, 머리글과 쪽을 붙인다", () => {
    const rows = structureEditRows({
      timeline_items: [
        { id: "t2", seq: 2, description: "둘째", source_page: 4, status: "review", occurred_at: "2025-09-19T03:05:00Z" },
        { id: "t1", seq: 1, description: "첫째", source_page: null, status: "published" },
      ],
      causes: [
        { id: "c2", level: "root", analyst: "kins", description: "근본", source_page: 9, status: "draft" },
        { id: "c1", level: "direct", analyst: "operator", description: "직접", status: "draft" },
      ],
      actions: [{ id: "a1", term: "long", description: "조치", due_text: "2026년", status: "draft" }],
      lessons: [{ id: "l1", text: "교훈 글", status: "published" }, { text: "id 없음" }],
    });
    expect(rows.map((r) => r.id)).toEqual(["t1", "t2", "c1", "c2", "a1", "l1"]);
    expect(rows[1]).toMatchObject({ heading: "타임라인 2 · 2025-09-19 12:05", page: 4, published: false });
    expect(structureEditRows({ timeline_items: [{ id: "t", seq: 1, description: "정지", occurred_at: "2026-08-11T11:55:50Z" }] })[0].heading).toBe(
      "타임라인 1 · 2026-08-11 20:55:50",
    );
    expect(rows[0]).toMatchObject({ heading: "타임라인 1", page: null, published: true });
    expect(rows[2].heading).toBe("직접 원인 · 원전운영자 분석");
    expect(rows[4]).toMatchObject({ heading: "중장기 조치", dueText: "2026년", page: null });
    expect(rows[5]).toMatchObject({ table: "lessons", text: "교훈 글" });
  });
});
