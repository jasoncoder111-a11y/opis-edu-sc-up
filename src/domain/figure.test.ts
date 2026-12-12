import { describe, expect, it } from "vitest";
import { toEventFigures, type FigureRow } from "./figure";

const row = (over: Partial<FigureRow>): FigureRow => ({
  id: "f",
  page: 1,
  figure_no: null,
  caption: null,
  storage_path: "e/p001_img01.png",
  rotation: 0,
  status: "draft",
  qa_status: null,
  ...over,
});

describe("toEventFigures", () => {
  it("쪽 순서로 정렬하고 URL 없는 행은 뺀다", () => {
    const rows = [
      row({ id: "b", page: 3, storage_path: "e/p003.png" }),
      row({ id: "a", page: 1, storage_path: "e/p001.png" }),
      row({ id: "x", page: 2, storage_path: "e/missing.png" }),
    ];
    const urls = new Map([
      ["e/p003.png", "u3"],
      ["e/p001.png", "u1"],
    ]);
    expect(toEventFigures(rows, urls).map((f) => f.id)).toEqual(["a", "b"]);
  });

  it("검수 통과 여부와 회전값을 정리한다", () => {
    const urls = new Map([["e/p001_img01.png", "u"]]);
    const [draft] = toEventFigures([row({ rotation: 45 })], urls);
    expect(draft.reviewed).toBe(false);
    expect(draft.rotation).toBe(0);
    const [ok] = toEventFigures([row({ status: "published", qa_status: "passed", rotation: 90 })], urls);
    expect(ok.reviewed).toBe(true);
    expect(ok.rotation).toBe(90);
  });
});
