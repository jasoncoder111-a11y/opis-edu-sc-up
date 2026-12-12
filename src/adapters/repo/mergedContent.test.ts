import { describe, expect, it } from "vitest";
import type { OpisEvent } from "@/domain/event";
import type { Scenario } from "@/domain/scenario";
import type { PublishedScenarioSource } from "@/ports/contentRepo";
import { createLocalContentReader } from "./localContent";
import { withPublishedScenarios } from "./mergedContent";

const event = { id: "E1", opisEventSeqn: 1, eventDate: "2025-01-01", eventTime: null, unit: "U", title: "T", inesGrade: 0, safetyCultureUpgrade: false, agendaNo: "", files: [], status: "published" } satisfies OpisEvent;
const scenario = (id: string, eventId = "E1", isSample = false): Scenario => ({
  id, eventId, jobMode: "operator", title: id, summary: "", difficulty: 1, status: "published", qaStatus: "passed", isSample, causeChain: [], lessons: [], scenes: [],
});
const sample = scenario("sample", "E1", true);
const base = createLocalContentReader([event], [sample]);

function remote(list: Scenario[] | null, fail = false): PublishedScenarioSource {
  return {
    listPublished: async (f) => {
      if (fail) throw new Error("down");
      return list && list.filter((s) => !f?.eventId || s.eventId === f.eventId);
    },
    getPublished: async (id) => (list === null ? null : list.find((s) => s.id === id)),
  };
}

describe("withPublishedScenarios", () => {
  it("저장소 예시 뒤에 서버 게시 시나리오를 붙인다 (모르는 사건의 시나리오는 뺀다)", async () => {
    const r = withPublishedScenarios(base, remote([scenario("db1"), scenario("db2", "E9")]));
    expect((await r.listScenarios()).map((s) => s.id)).toEqual(["sample", "db1"]);
    expect((await r.listScenarios({ eventId: "E1" })).map((s) => s.id)).toEqual(["sample", "db1"]);
    expect((await r.getScenario("db1"))?.id).toBe("db1");
    expect(await r.getScenario("db2")).toBeUndefined();
    expect((await r.getScenario("sample"))?.isSample).toBe(true);
  });

  it("로그인 전·연결 실패면 저장소 예시만 (로컬 모드와 같다)", async () => {
    for (const src of [remote(null), remote([scenario("db1")], true)]) {
      const r = withPublishedScenarios(base, src);
      expect((await r.listScenarios()).map((s) => s.id)).toEqual(["sample"]);
    }
    expect(await withPublishedScenarios(base, remote(null)).getScenario("db1")).toBeUndefined();
  });
});
