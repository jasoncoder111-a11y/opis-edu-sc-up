import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import {
  FONT_SIZE_INIT_SCRIPT,
  FONT_SIZE_KEY,
  FONT_SIZES,
  readFontSize,
  subscribeFontSize,
  writeFontSize,
} from "./fontSizePref";

function memoryStorage(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

const broken = {
  getItem: () => {
    throw new Error("denied");
  },
  setItem: () => {
    throw new Error("denied");
  },
};

describe("글자 크기 설정", () => {
  it("3단계: 보통·크게·아주 크게", () => {
    expect(FONT_SIZES.map((s) => s.label)).toEqual(["보통", "크게", "아주 크게"]);
  });

  it("기본은 보통이고 알 수 없는 값도 보통", () => {
    expect(readFontSize(memoryStorage())).toBe("base");
    expect(readFontSize(null)).toBe("base");
    expect(readFontSize(memoryStorage({ [FONT_SIZE_KEY]: "huge" }))).toBe("base");
    expect(readFontSize(broken)).toBe("base");
  });

  it("바꾸면 저장되고 루트에 반영된다", () => {
    const s = memoryStorage();
    const root = { dataset: {} as DOMStringMap };
    writeFontSize("xlarge", s, root);
    expect(s.m.get(FONT_SIZE_KEY)).toBe("xlarge");
    expect(readFontSize(s)).toBe("xlarge");
    expect(root.dataset.fontSize).toBe("xlarge");
  });

  it("저장소 오류가 나도 화면에는 반영된다", () => {
    const root = { dataset: {} as DOMStringMap };
    expect(() => writeFontSize("large", broken, root)).not.toThrow();
    expect(root.dataset.fontSize).toBe("large");
  });

  it("바꾸면 구독자에게 알린다", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeFontSize(listener);
    writeFontSize("large", memoryStorage(), null);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    writeFontSize("base", memoryStorage(), null);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("첫 그림 전 스크립트", () => {
  function run(storage: unknown) {
    const documentElement = { dataset: {} as Record<string, string> };
    runInNewContext(FONT_SIZE_INIT_SCRIPT, { localStorage: storage, document: { documentElement } });
    return documentElement.dataset.fontSize;
  }

  it("저장된 크기를 적용한다", () => {
    expect(run(memoryStorage({ [FONT_SIZE_KEY]: "large" }))).toBe("large");
  });

  it("값이 없거나 이상하거나 저장소 오류면 그대로 둔다", () => {
    expect(run(memoryStorage())).toBeUndefined();
    expect(run(memoryStorage({ [FONT_SIZE_KEY]: "<script>" }))).toBeUndefined();
    expect(run(broken)).toBeUndefined();
  });
});
