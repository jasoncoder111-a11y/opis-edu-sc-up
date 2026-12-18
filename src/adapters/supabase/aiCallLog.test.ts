import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyUsageLog, type AiUsageLog } from "@/domain/aiCallLog";

const rpc = vi.fn();
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));
const { supabaseAiUsageWriter } = await import("./aiCallLog");

const SERVER = { SUPABASE_SERVICE_ROLE_KEY: "service-secret" };
function sample(): AiUsageLog {
  const log = emptyUsageLog();
  log.calls.push(
    { purpose: "embedding", status: "ok", latencyMs: 120, tokensIn: 12, tokensOut: null, error: null },
    { purpose: "rag", status: "error", latencyMs: 900, tokensIn: null, tokensOut: null, error: "rate_limit" },
  );
  log.cacheMisses = 1;
  return log;
}

describe("AI 호출 기록 저장 어댑터", () => {
  afterEach(() => {
    rpc.mockReset();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("서버 전용 키가 없으면 기록하지 않는다", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    expect(supabaseAiUsageWriter({})).toBeNull();
    expect(supabaseAiUsageWriter({ SUPABASE_SERVICE_ROLE_KEY: "  " })).toBeNull();
  });

  it("호출 행은 log_ai_calls로 한 번에, 캐시 수는 rag_cache_count로", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    rpc.mockResolvedValue({ error: null });
    await supabaseAiUsageWriter(SERVER)!.write(sample());
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(1, "log_ai_calls", {
      p_rows: [
        { purpose: "embedding", status: "ok", latency_ms: 120, tokens_in: 12, tokens_out: null, error: null },
        { purpose: "rag", status: "error", latency_ms: 900, tokens_in: null, tokens_out: null, error: "rate_limit" },
      ],
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "rag_cache_count", { p_hits: 0, p_misses: 1 });
  });

  it("기록할 것이 없으면 부르지 않는다", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    await supabaseAiUsageWriter(SERVER)!.write(emptyUsageLog());
    expect(rpc).not.toHaveBeenCalled();
  });

  it("실패해도 throw하지 않고, 서버 로그에는 오류 코드만 남긴다", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ error: { code: "PGRST202", message: "function not found service-secret" } });
    rpc.mockRejectedValueOnce(new Error("network down service-secret"));
    await expect(supabaseAiUsageWriter(SERVER)!.write(sample())).resolves.toBeUndefined();
    const logged = warn.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(logged).toContain("PGRST202");
    expect(logged).toContain("exception");
    expect(logged).not.toContain("service-secret");
    expect(logged).not.toContain("not found");
  });
});
