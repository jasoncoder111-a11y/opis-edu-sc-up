import { describe, expect, it } from "vitest";
import { tabIndexAfterKey } from "./tabKeys";

describe("탭 키보드 이동", () => {
  it("좌우 화살표는 끝에서 처음으로 돈다", () => {
    expect(tabIndexAfterKey("ArrowRight", 0, 5)).toBe(1);
    expect(tabIndexAfterKey("ArrowRight", 4, 5)).toBe(0);
    expect(tabIndexAfterKey("ArrowLeft", 0, 5)).toBe(4);
  });
  it("Home·End, 그 밖의 키", () => {
    expect(tabIndexAfterKey("Home", 3, 5)).toBe(0);
    expect(tabIndexAfterKey("End", 1, 5)).toBe(4);
    expect(tabIndexAfterKey("Enter", 1, 5)).toBeNull();
    expect(tabIndexAfterKey("ArrowRight", 0, 0)).toBeNull();
  });
});
