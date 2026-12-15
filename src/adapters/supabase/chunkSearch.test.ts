import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("./server", () => ({ createSupabaseServer: async () => null }));

import { supabaseChunkSearcher, supabaseEventIdByFolder, toFoundChunk } from "./chunkSearch";

describe("search_chunks 행 → 근거 청크", () => {
  const row = {
    chunk_id: "c1",
    event_id: "e1",
    document_kind: "investigation",
    page: 7,
    section: "2.2",
    content: "본문",
    score: 0.9,
    event_folder: "2025-09-19_월성2호기",
    event_date: "2025-09-19",
    event_unit: "월성2호기",
    event_title: "감속재 누설",
  };
  it("사건·문서 종류·쪽·내용을 옮긴다", () => {
    expect(toFoundChunk(row)).toEqual({
      eventId: "e1",
      eventFolder: "2025-09-19_월성2호기",
      eventLabel: "2025.09.19 · 월성2호기",
      documentKind: "investigation",
      page: 7,
      section: "2.2",
      content: "본문",
    });
    expect(toFoundChunk({ ...row, section: null })?.section).toBeNull();
  });
  it.each([
    ["모르는 문서 종류", { ...row, document_kind: "memo" }],
    ["쪽이 숫자가 아님", { ...row, page: "7" }],
    ["쪽이 0", { ...row, page: 0 }],
    ["빈 내용", { ...row, content: " " }],
    ["사건 id 없음", { ...row, event_id: null }],
    ["사건 폴더명 없음 (017 전 함수)", { ...row, event_folder: undefined }],
    ["사건 날짜 없음", { ...row, event_date: null }],
    ["호기 없음", { ...row, event_unit: "" }],
    ["행이 아님", null],
  ])("%s → 버린다", (_name, bad) => {
    expect(toFoundChunk(bad)).toBeNull();
  });
  it("Supabase 설정이 없으면(로컬 모드) unavailable", async () => {
    expect(await supabaseChunkSearcher.search({ query: "q", embedding: null })).toMatchObject({ ok: false, code: "unavailable" });
  });
  it("Supabase 설정이 없으면 폴더명을 사건 id로 바꾸지 못한다 (null)", async () => {
    expect(await supabaseEventIdByFolder("2025-09-19_월성2호기")).toBeNull();
  });
});
