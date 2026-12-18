import { describe, expect, it } from "vitest";
import type { PushMessage } from "@/domain/notification";
import type { DailyPushDeps, DuePush } from "@/ports/notifications";
import { CLAIM_BATCH, runDailyPush, TIME_BUDGET_MS } from "./runDailyPush";

const dev = (endpoint: string, jobMode: DuePush["jobMode"] = null): DuePush => ({ endpoint, p256dh: "k", auth: "a", jobMode });

/** batches: claim을 부를 때마다 차례로 돌려줄 묶음 (다 쓰면 빈 목록 = 받을 사람 없음) */
function fake(batches: DuePush[][], codes: Record<string, number | undefined | "throw">) {
  const calls = { claim: [] as [string, number, number][], sent: [] as [string, PushMessage][], removed: [] as string[] };
  const queue = [...batches];
  const deps: DailyPushDeps = {
    async claim(day, hour, limit) {
      calls.claim.push([day, hour, limit]);
      return queue.shift() ?? [];
    },
    async send(sub, message) {
      calls.sent.push([sub.endpoint, message]);
      const c = codes[sub.endpoint];
      if (c === "throw") throw new Error("network");
      return c;
    },
    async remove(endpoint) {
      calls.removed.push(endpoint);
    },
  };
  return { deps, calls };
}

describe("하루 한 번 알림 보내기", () => {
  const now = new Date("2026-12-17T23:05:00Z"); // 서울 12-18 08:05

  it("서울 날짜·시로 받을 사람을 먼저 표시하고 보낸다", async () => {
    const { deps, calls } = fake([[dev("https://a", "maintenance"), dev("https://b")]], { "https://a": 201, "https://b": 201 });
    const r = await runDailyPush(deps, now);
    expect(calls.claim).toEqual([
      ["2026-12-18", 8, CLAIM_BATCH],
      ["2026-12-18", 8, CLAIM_BATCH],
    ]);
    expect(r).toEqual({
      day: "2026-12-18", hour: 8, devices: 2, sent: 2, expired: 0, failed: 0, skipped: 0, stoppedEarly: false,
    });
    expect(calls.sent[0][1].url).toBe("/daily");
    expect(calls.sent[0][1].body).toMatch(/작업|정비/);
  });

  it("404·410은 구독을 지우고, 그 밖의 실패는 다시 보내지 않는다", async () => {
    const { deps, calls } = fake([[dev("https://gone"), dev("https://old"), dev("https://busy"), dev("https://net")]], {
      "https://gone": 410,
      "https://old": 404,
      "https://busy": 429,
      "https://net": "throw",
    });
    const r = await runDailyPush(deps, now);
    expect(r).toMatchObject({ devices: 4, sent: 0, expired: 2, failed: 2 });
    expect(calls.removed.sort()).toEqual(["https://gone", "https://old"]);
    expect(calls.sent).toHaveLength(4);
  });

  it("받을 사람이 없으면 아무것도 보내지 않는다", async () => {
    const { deps, calls } = fake([], {});
    expect(await runDailyPush(deps, now)).toMatchObject({ devices: 0, sent: 0 });
    expect(calls.sent).toHaveLength(0);
    expect(calls.claim).toHaveLength(1);
  });

  it("받을 사람이 없을 때까지 묶음을 되풀이한다", async () => {
    const { deps, calls } = fake([[dev("https://a")], [dev("https://b")], [dev("https://c")]], {});
    const r = await runDailyPush(deps, now);
    expect(calls.claim).toHaveLength(4);
    expect(r).toMatchObject({ devices: 3, failed: 3, stoppedEarly: false });
  });

  it("시간 예산을 넘기면 새 묶음을 가져오지 않는다", async () => {
    let t = 0;
    const { deps, calls } = fake([[dev("https://a")], [dev("https://b")]], { "https://a": 201, "https://b": 201 });
    const slow: DailyPushDeps = {
      ...deps,
      async send(sub, m) {
        t += TIME_BUDGET_MS; // 보내기 한 번에 예산을 다 쓴다
        return deps.send(sub, m);
      },
    };
    const r = await runDailyPush(slow, now, () => t);
    expect(calls.claim).toHaveLength(1);
    expect(r).toMatchObject({ devices: 1, sent: 1, skipped: 0, stoppedEarly: true });
  });

  it("묶음 중간에 예산이 다하면 남은 기기는 보내지 않고 건너뜀으로 센다", async () => {
    let t = 0;
    const many = Array.from({ length: 45 }, (_, i) => dev(`https://d${i}`));
    const { deps } = fake([many], {});
    const slow: DailyPushDeps = {
      ...deps,
      async send(sub, m) {
        t += TIME_BUDGET_MS / 20; // 20개(한 번에 보내는 수) 보내면 예산 소진
        return deps.send(sub, m);
      },
    };
    const r = await runDailyPush(slow, now, () => t);
    expect(r).toMatchObject({ devices: 45, failed: 20, skipped: 25, stoppedEarly: true });
  });
});
