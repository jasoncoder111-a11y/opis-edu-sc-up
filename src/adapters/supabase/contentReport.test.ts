import { afterEach, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("./server", () => ({ createSupabaseServer: async () => ({ rpc }) }));

import { supabaseContentReporter } from "./contentReport";

const SCENE = "72000000-0000-0000-0000-000000000001";
afterEach(() => {
  rpc.mockReset();
  vi.restoreAllMocks();
});

it.each(["saved", "duplicate", "limit"] as const)("함수 결과 %s를 그대로 알린다", async (data) => {
  rpc.mockResolvedValue({ data, error: null });
  expect(await supabaseContentReporter.reportScene(SCENE, "시각이 달라요")).toBe(data);
  expect(rpc).toHaveBeenCalledWith("report_scene", { p_scene_id: SCENE, p_reason: "시각이 달라요" });
});

it("로그인이 풀렸으면 signedOut", async () => {
  rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
  expect(await supabaseContentReporter.reportScene(SCENE, null)).toBe("signedOut");
});

it("027 적용 전(함수 없음)이면 failed이고, 쓴 글은 서버 기록에 남기지 않는다", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "함수 없음" } });
  expect(await supabaseContentReporter.reportScene(SCENE, "비밀 글")).toBe("failed");
  expect(log.mock.calls.flat().join(" ")).toContain("PGRST202");
  expect(log.mock.calls.flat().join(" ")).not.toContain("비밀 글");
});

it("장면 id가 uuid가 아니면(예시 콘텐츠) DB를 부르지 않는다", async () => {
  expect(await supabaseContentReporter.reportScene("scene-1", null)).toBe("failed");
  expect(rpc).not.toHaveBeenCalled();
});
