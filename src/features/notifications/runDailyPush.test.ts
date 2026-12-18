import { describe, expect, it } from "vitest";
import type { PushMessage } from "@/domain/notification";
import type { DailyPushDeps, DuePush } from "@/ports/notifications";
import { runDailyPush } from "./runDailyPush";

const dev = (endpoint: string, jobMode: DuePush["jobMode"] = null): DuePush => ({ endpoint, p256dh: "k", auth: "a", jobMode });

function fake(due: DuePush[], codes: Record<string, number | undefined | "throw">) {
  const calls = { claim: [] as [string, number][], sent: [] as [string, PushMessage][], removed: [] as string[] };
  const deps: DailyPushDeps = {
    async claim(day, hour) {
      calls.claim.push([day, hour]);
      return due;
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
    const { deps, calls } = fake([dev("https://a", "maintenance"), dev("https://b")], { "https://a": 201, "https://b": 201 });
    const r = await runDailyPush(deps, now);
    expect(calls.claim).toEqual([["2026-12-18", 8]]);
    expect(r).toEqual({ day: "2026-12-18", hour: 8, devices: 2, sent: 2, expired: 0, failed: 0 });
    expect(calls.sent[0][1].url).toBe("/daily");
    expect(calls.sent[0][1].body).toMatch(/작업|정비/);
  });

  it("404·410은 구독을 지우고, 그 밖의 실패는 다시 보내지 않는다", async () => {
    const { deps, calls } = fake([dev("https://gone"), dev("https://old"), dev("https://busy"), dev("https://net")], {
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
  });
});
