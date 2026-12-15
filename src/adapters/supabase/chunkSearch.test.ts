import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("./server", () => ({ createSupabaseServer: async () => null }));

import { supabaseChunkSearcher, toFoundChunk } from "./chunkSearch";

describe("search_chunks 행 → 근거 청크", () => {
  const row = { chunk_id: "c1", event_id: "e1", document_kind: "investigation", page: 7, section: "2.2", content: "본문", score: 0.9 };
  it("문서 종류·쪽·내용을 옮긴다", () => {
    expect(toFoundChunk(row)).toEqual({ documentKind: "investigation", page: 7, section: "2.2", content: "본문" });
    expect(toFoundChunk({ ...row, section: null })?.section).toBeNull();
  });
  it.each([
    ["모르는 문서 종류", { ...row, document_kind: "memo" }],
    ["쪽이 숫자가 아님", { ...row, page: "7" }],
    ["쪽이 0", { ...row, page: 0 }],
    ["빈 내용", { ...row, content: " " }],
    ["행이 아님", null],
  ])("%s → 버린다", (_name, bad) => {
    expect(toFoundChunk(bad)).toBeNull();
  });
  it("Supabase 설정이 없으면(로컬 모드) unavailable", async () => {
    expect(await supabaseChunkSearcher.search({ query: "q", embedding: null })).toMatchObject({ ok: false, code: "unavailable" });
  });
});
