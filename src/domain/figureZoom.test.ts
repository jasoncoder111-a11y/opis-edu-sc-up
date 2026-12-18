import { describe, expect, it } from "vitest";
import { MAX_SCALE, MIN_SCALE, ZOOM_RESET, clampOffset, clampScale, pinchScale, toggleZoom, zoomAt } from "./figureZoom";

describe("clampScale", () => {
  it("1배~4배 사이로 막는다", () => {
    expect(clampScale(0.3)).toBe(MIN_SCALE);
    expect(clampScale(2.5)).toBe(2.5);
    expect(clampScale(9)).toBe(MAX_SCALE);
  });
  it("숫자가 아니면 원래 크기", () => {
    expect(clampScale(Number.NaN)).toBe(MIN_SCALE);
    expect(clampScale(Infinity)).toBe(MIN_SCALE);
  });
});

describe("clampOffset", () => {
  it("원래 크기에서는 움직이지 않는다", () => {
    expect(clampOffset({ scale: 1, x: 50, y: -20 }, 400, 300)).toEqual(ZOOM_RESET);
  });
  it("확대하면 가장자리까지만 움직인다: ±size·(scale−1)/2", () => {
    // 2배: x는 ±200, y는 ±150
    expect(clampOffset({ scale: 2, x: 500, y: -500 }, 400, 300)).toEqual({ scale: 2, x: 200, y: -150 });
    expect(clampOffset({ scale: 2, x: 30, y: 40 }, 400, 300)).toEqual({ scale: 2, x: 30, y: 40 });
  });
  it("배율도 함께 막는다", () => {
    expect(clampOffset({ scale: 10, x: 0, y: 0 }, 400, 300).scale).toBe(MAX_SCALE);
  });
});

describe("pinchScale", () => {
  it("손가락 거리 비율만큼 배율을 바꾸고 범위를 지킨다", () => {
    expect(pinchScale(1, 100, 200)).toBe(2);
    expect(pinchScale(2, 100, 50)).toBe(1);
    expect(pinchScale(3, 100, 400)).toBe(MAX_SCALE);
  });
  it("시작 거리가 0이면 시작 배율 그대로", () => {
    expect(pinchScale(2, 0, 100)).toBe(2);
  });
});

describe("zoomAt / toggleZoom", () => {
  it("가운데를 확대하면 이동이 없다", () => {
    expect(zoomAt(ZOOM_RESET, 2, 0, 0, 400, 300)).toEqual({ scale: 2, x: 0, y: 0 });
  });
  it("누른 점이 제자리에 남는다", () => {
    // 오른쪽 위(100, −50)를 2배로: 그 점 아래 그림 위치가 그대로 → offset = p − p·2 = −p
    expect(zoomAt(ZOOM_RESET, 2, 100, -50, 400, 300)).toEqual({ scale: 2, x: -100, y: 50 });
  });
  it("두 번 탭: 원래 크기면 2배, 확대 중이면 원래 크기", () => {
    const zoomed = toggleZoom(ZOOM_RESET, 0, 0, 400, 300);
    expect(zoomed.scale).toBe(2);
    expect(toggleZoom(zoomed, 10, 10, 400, 300)).toEqual(ZOOM_RESET);
  });
});
