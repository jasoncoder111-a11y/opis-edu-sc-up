/**
 * 그림 전체화면 확대 계산 (05_UXUI 5.3 "탭하면 확대", 5.6 "탭하면 전체화면 핀치 줌", 03_PRD F-LIB-04). 순수 함수만.
 * 그림은 화면 크기 상자에 맞춰(object-contain) 그리고, 상자 전체를 `translate(x, y) scale(s)`로 움직인다.
 */
export const MIN_SCALE = 1;
export const MAX_SCALE = 4;
/** 두 번 탭·확대 버튼 한 번에 바뀌는 배율 */
export const ZOOM_STEP = 2;

export interface Zoom {
  scale: number;
  x: number;
  y: number;
}

export const ZOOM_RESET: Zoom = { scale: 1, x: 0, y: 0 };

export function clampScale(s: number): number {
  if (!Number.isFinite(s)) return MIN_SCALE;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
}

/** 확대한 상자가 화면 밖으로 빠져 빈 곳만 보이지 않게 이동량을 막는다. 축마다 ±size·(scale−1)/2 */
export function clampOffset(z: Zoom, width: number, height: number): Zoom {
  const scale = clampScale(z.scale);
  const limX = (Math.max(0, width) * (scale - 1)) / 2;
  const limY = (Math.max(0, height) * (scale - 1)) / 2;
  const clamp = (v: number, lim: number) => (Number.isFinite(v) ? Math.min(lim, Math.max(-lim, v)) : 0) || 0;
  return { scale, x: clamp(z.x, limX), y: clamp(z.y, limY) };
}

/** 핀치: 시작 배율 × (지금 손가락 거리 / 시작 거리) */
export function pinchScale(startScale: number, startDistance: number, distance: number): number {
  if (startDistance <= 0) return clampScale(startScale);
  return clampScale((startScale * distance) / startDistance);
}

/**
 * 화면의 한 점(상자 가운데 기준 좌표 px, py)을 고정한 채 배율을 바꾼다. 두 번 탭한 곳을 확대할 때 쓴다.
 * 점 p 아래 그림 위치는 (p − offset)/scale 이므로, 새 offset = p − (p − offset)·next/scale.
 */
export function zoomAt(z: Zoom, nextScale: number, px: number, py: number, width: number, height: number): Zoom {
  const next = clampScale(nextScale);
  const ratio = next / clampScale(z.scale);
  return clampOffset({ scale: next, x: px - (px - z.x) * ratio, y: py - (py - z.y) * ratio }, width, height);
}

/** 두 번 탭: 원래 크기면 ZOOM_STEP배로, 확대 중이면 원래 크기로 */
export function toggleZoom(z: Zoom, px: number, py: number, width: number, height: number): Zoom {
  return z.scale > MIN_SCALE ? ZOOM_RESET : zoomAt(z, ZOOM_STEP, px, py, width, height);
}
