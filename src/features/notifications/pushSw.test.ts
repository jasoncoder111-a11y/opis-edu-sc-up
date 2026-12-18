/** 알림 전용 서비스 워커(public/push-sw.js)를 그대로 불러 처리기를 시험한다 (가짜 self) */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://app.test";
const src = readFileSync(resolve(__dirname, "../../../public/push-sw.js"), "utf8");

type Handler = (event: Record<string, unknown>) => void;

function load() {
  const handlers: Record<string, Handler> = {};
  const shown: { title: string; options: { data: { url: string } } }[] = [];
  const opened: string[] = [];
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, fn: Handler) => (handlers[type] = fn),
    registration: {
      showNotification: async (title: string, options: { data: { url: string } }) => void shown.push({ title, options }),
    },
    clients: { openWindow: async (url: string) => void opened.push(url) },
  };
  new Function("self", src)(self);
  const waits: Promise<unknown>[] = [];
  const waitUntil = (p: Promise<unknown>) => void waits.push(p);
  return {
    push: async (payload: unknown) => {
      handlers.push({ data: { json: () => payload }, waitUntil });
      await Promise.all(waits);
      return shown.at(-1)!;
    },
    click: async (url: unknown) => {
      handlers.notificationclick({ notification: { close: () => {}, data: { url } }, waitUntil });
      await Promise.all(waits);
      return opened.at(-1)!;
    },
  };
}

const BAD = ["//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "https://evil.com/daily", "javascript:alert(1)", 42, null];

describe("알림 서비스 워커", () => {
  it("문구를 보여 주고 같은 사이트 경로를 담는다", async () => {
    const sw = load();
    const n = await sw.push({ title: "나라면 ?!", body: "오늘의 3분 도전", url: "/daily" });
    expect(n.title).toBe("나라면 ?!");
    expect(n.options.data.url).toBe(`${ORIGIN}/daily`);
  });

  it.each(BAD)("push: 다른 사이트 주소 %j 는 /daily로", async (url) => {
    const n = await load().push({ title: "t", body: "b", url });
    expect(n.options.data.url).toBe(`${ORIGIN}/daily`);
  });

  it.each(BAD)("누르기: 다른 사이트 주소 %j 는 /daily로", async (url) => {
    expect(await load().click(url)).toBe(`${ORIGIN}/daily`);
  });

  it("누르기: 같은 사이트 경로는 그대로", async () => {
    expect(await load().click("/events?x=1")).toBe(`${ORIGIN}/events?x=1`);
  });

  it("내용을 읽을 수 없으면 기본 문구", async () => {
    const sw = load();
    const n = await sw.push(undefined);
    expect(n.title).toBe("나라면 ?!");
    expect(n.options.data.url).toBe(`${ORIGIN}/daily`);
  });
});
