import { describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("./server", () => ({ createSupabaseServer: async () => client.current }));

import { supabaseScenarioReader } from "./scenarios";

const EVENT = "00000000-0000-0000-0000-0000000000e1";
const ROW = {
  id: "20000000-0000-0000-0000-000000000003",
  job_mode: "operator",
  title: "운전원",
  summary: null,
  difficulty: 2,
  status: "published",
  qa_status: "passed",
  reviewed_at: "2026-12-12T01:00:00+00:00",
  cause_chain: [],
  lessons: [],
  events: { id: EVENT, source_folder: "2025-09-19_월성2호기" },
  scenes: [
    {
      id: "s1", seq: 1, clock_label: null, narrative: "n", question: "q", visible_info: [],
      choices: [
        { id: "c1", seq: 1, label: "A", is_best: true, outcome_text: "o", why_plausible: "w", missed_cues: "m", correct_action: "c", citations: [{ document: "investigation", page: 6 }] },
      ],
    },
  ],
};

/** scenarios 조회 결과와 causes 조회 결과를 돌려주는 가짜 클라이언트 */
function fake(causes: { data: unknown; error: unknown }) {
  const causeQueries: { in?: [string, string[]]; eq?: [string, string] }[] = [];
  const scenarioQuery = {
    eq: () => scenarioQuery,
    order: async () => ({ data: [ROW], error: null }),
  };
  const from = (table: string) => {
    if (table === "scenarios") return { select: () => scenarioQuery };
    const q: { in?: [string, string[]]; eq?: [string, string] } = {};
    causeQueries.push(q);
    return {
      select: () => ({
        in: (col: string, ids: string[]) => {
          q.in = [col, ids];
          return { eq: async (c: string, v: string) => ((q.eq = [c, v]), causes) };
        },
      }),
    };
  };
  client.current = { auth: { getClaims: async () => ({ data: { claims: { sub: "u" } } }) }, from };
  return causeQueries;
}

describe("게시 시나리오 읽기 → 장면 원인유형 태그", () => {
  it("사건의 게시된 원인 행에서 장면 태그를 계산한다", async () => {
    const q = fake({ data: [{ event_id: EVENT, cause_tags: ["확인 수단", "기타"], source_page: 6 }], error: null });
    const list = await supabaseScenarioReader.listPublished();
    expect(list?.[0].scenes[0].causeTags).toEqual(["확인 수단"]);
    expect(q[0]).toEqual({ in: ["event_id", [EVENT]], eq: ["status", "published"] });
  });

  it("원인을 읽지 못해도 시나리오는 태그 없이 그대로 돌려준다", async () => {
    fake({ data: null, error: { message: "x" } });
    const list = await supabaseScenarioReader.listPublished();
    expect(list).toHaveLength(1);
    expect(list?.[0].scenes[0].causeTags).toBeUndefined();
  });
});
