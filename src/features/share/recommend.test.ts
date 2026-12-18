import { describe, expect, it, vi } from "vitest";
import { recommendShare, shareOrCopy, type ShareData } from "./recommend";

const event = { id: "월성2-2025 08", title: "감속재정화계통 중수누설" };

describe("recommendShare", () => {
  it("사건 상세 주소를 만들고 id를 인코딩한다", () => {
    const d = recommendShare(event, "https://edu.example.kr/sim/abc");
    expect(d.url).toBe(`https://edu.example.kr/events/${encodeURIComponent(event.id)}`);
    expect(new URL(d.url).pathname.startsWith("/events/")).toBe(true);
  });

  it("문구는 사건 제목과 차분한 권유만 — 점수·XP·선택·압박 문구가 없다", () => {
    const d = recommendShare(event, "https://edu.example.kr");
    expect(d.title).toBe("감속재정화계통 중수누설 · 나라면");
    expect(d.text).toContain("감속재정화계통 중수누설");
    for (const banned of ["XP", "점", "%", "정답", "오답", "틀", "실수", "놓치", "지금 바로", "안 하면"]) {
      expect(d.text).not.toContain(banned);
      expect(d.title).not.toContain(banned);
    }
  });
});

describe("shareOrCopy", () => {
  const data: ShareData = { title: "t", text: "x", url: "https://edu.example.kr/events/a" };

  it("공유 창이 있으면 공유한다", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn();
    expect(await shareOrCopy(data, { share, clipboard: { writeText } })).toBe("shared");
    expect(share).toHaveBeenCalledWith(data);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("사용자가 공유 창을 닫으면 복사하지 않고 끝낸다", async () => {
    const abort = Object.assign(new Error("closed"), { name: "AbortError" });
    const writeText = vi.fn();
    expect(await shareOrCopy(data, { share: vi.fn().mockRejectedValue(abort), clipboard: { writeText } })).toBe(
      "cancelled",
    );
    expect(writeText).not.toHaveBeenCalled();
  });

  it("공유 창이 없거나 canShare가 거절하거나 공유가 실패하면 링크만 복사한다", async () => {
    for (const nav of [
      {},
      { share: vi.fn(), canShare: () => false },
      { share: vi.fn().mockRejectedValue(new Error("NotAllowedError")) },
    ]) {
      const writeText = vi.fn().mockResolvedValue(undefined);
      expect(await shareOrCopy(data, { ...nav, clipboard: { writeText } })).toBe("copied");
      expect(writeText).toHaveBeenCalledWith(data.url);
    }
  });

  it("복사도 안 되면 failed", async () => {
    expect(await shareOrCopy(data, {})).toBe("failed");
    expect(await shareOrCopy(data, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("x")) } })).toBe(
      "failed",
    );
  });
});
