"use client";
import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { EventFigure } from "@/domain/figure";
import {
  MAX_SCALE,
  MIN_SCALE,
  ZOOM_RESET,
  ZOOM_STEP,
  clampOffset,
  pinchScale,
  toggleZoom,
  zoomAt,
  type Zoom,
} from "@/domain/figureZoom";
import { SampleLabel } from "@/features/ui";

/** 그림 대체 글: 캡션, 없으면 "보고서 N쪽 그림" */
export function figureAlt(f: EventFigure): string {
  return f.caption ?? `보고서 ${f.page ?? ""}쪽 그림`;
}

/** 그림 아래 설명 줄: 쪽 · 그림 번호 · 캡션 */
export function figureLine(f: EventFigure): string {
  return [f.page ? `${f.page}쪽` : "", f.figureNo ?? "", f.caption ?? ""].filter(Boolean).join(" ");
}

const DOUBLE_TAP_MS = 300;
const TAP_SLOP = 10;

/**
 * 그림 2열 갤러리 + 전체화면 확대 보기 (T3.5 "탭하면 전체화면 핀치 줌", T3.6 "탭하면 확대", 03_PRD F-LIB-04).
 * 네이티브 <dialog>.showModal(): 포커스 가둠, Esc·안드로이드 뒤로 가기로 닫힘, 닫으면 누른 그림으로 포커스를 돌린다.
 * 두 손가락 벌리기·두 번 탭·확대 버튼으로 1~4배, 확대 중에는 한 손가락으로 옮긴다. 화질은 원본 그대로(따로 처리하지 않음).
 */
export function FigureGallery({ figures }: { figures: readonly EventFigure[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const triggers = useRef<(HTMLButtonElement | null)[]>([]);
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const open = (i: number) => {
    setOpenIndex(i);
    dialog.current?.showModal();
  };

  return (
    <>
      <ul className="grid grid-cols-2 gap-3">
        {figures.map((f, i) => (
          <li key={f.id} className="space-y-1">
            <button
              ref={(el) => {
                triggers.current[i] = el;
              }}
              type="button"
              aria-haspopup="dialog"
              aria-label={`${figureAlt(f)} 크게 보기`}
              onClick={() => open(i)}
              className="block w-full overflow-hidden rounded-card border border-line bg-white"
            >
              {/* 서명 URL은 1시간마다 바뀌어 next/image 최적화를 쓰지 않는다 */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={f.url}
                alt={figureAlt(f)}
                loading="lazy"
                className="aspect-[4/3] w-full object-contain"
                style={f.rotation ? { transform: `rotate(${f.rotation}deg)` } : undefined}
              />
            </button>
            <p className="text-caption text-ink-sub">{figureLine(f)}</p>
          </li>
        ))}
      </ul>
      <FigureDialog
        dialogRef={dialog}
        figure={openIndex === null ? null : (figures[openIndex] ?? null)}
        onClosed={() => {
          if (openIndex !== null) triggers.current[openIndex]?.focus();
          setOpenIndex(null);
        }}
      />
    </>
  );
}

function FigureDialog({
  dialogRef,
  figure,
  onClosed,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  figure: EventFigure | null;
  onClosed: () => void;
}) {
  const titleId = useId();
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClosed}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-bg p-0 text-ink"
    >
      {/* 그림마다 새로 그려 원래 크기에서 시작한다 */}
      {figure && <ZoomView key={figure.id} figure={figure} titleId={titleId} onClose={() => dialogRef.current?.close()} />}
    </dialog>
  );
}

function ZoomView({ figure, titleId, onClose }: { figure: EventFigure; titleId: string; onClose: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState<Zoom>(ZOOM_RESET);
  const [dragging, setDragging] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ scale: number; dist: number; x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);

  // 화면(상자) 크기: 그림 크기와 이동 한계를 정한다. ResizeObserver는 observe 직후 한 번 알려 준다.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const apply = (z: Zoom) => setZoom(clampOffset(z, size.w, size.h));

  /** 화면 좌표 → 상자 가운데 기준 좌표 */
  const local = (clientX: number, clientY: number) => {
    const r = stage.current!.getBoundingClientRect();
    return { px: clientX - r.left - r.width / 2, py: clientY - r.top - r.height / 2 };
  };

  const center = () => {
    const pts = [...pointers.current.values()];
    return {
      pts,
      cx: pts.reduce((s, p) => s + p.x, 0) / pts.length,
      cy: pts.reduce((s, p) => s + p.y, 0) / pts.length,
    };
  };

  /** 손가락 수가 바뀔 때마다 지금 상태에서 몸짓을 다시 시작한다 */
  const startGesture = (current: Zoom) => {
    const { pts, cx, cy } = center();
    const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    const moved = gesture.current?.moved ?? false;
    gesture.current = { scale: current.scale, dist, x: current.x, y: current.y, cx, cy, moved: moved && pts.length > 0 };
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    if (pointers.current.size === 0) gesture.current = null;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    startGesture(zoom);
    if (pointers.current.size > 1 && gesture.current) gesture.current.moved = true;
    setDragging(true);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!pointers.current.has(e.pointerId) || !g) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const { pts, cx, cy } = center();
    const dx = cx - g.cx;
    const dy = cy - g.cy;
    if (Math.hypot(dx, dy) > TAP_SLOP) g.moved = true;
    if (pts.length > 1) {
      // 두 손가락 가운데 아래 그림 위치를 고정한 채 배율을 바꾸고, 가운데가 움직인 만큼 옮긴다
      const scale = pinchScale(g.scale, g.dist, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
      const { px, py } = local(g.cx, g.cy);
      const ratio = scale / g.scale;
      apply({ scale, x: px - (px - g.x) * ratio + dx, y: py - (py - g.y) * ratio + dy });
    } else if (g.scale > MIN_SCALE) {
      apply({ scale: g.scale, x: g.x + dx, y: g.y + dy });
    }
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const tapped = pointers.current.size === 0 && !!gesture.current && !gesture.current.moved && e.type === "pointerup";
    if (pointers.current.size > 0) {
      startGesture(zoom);
      return;
    }
    gesture.current = null;
    setDragging(false);
    if (!tapped) return;
    const prev = lastTap.current;
    if (prev && e.timeStamp - prev.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < TAP_SLOP * 3) {
      const { px, py } = local(e.clientX, e.clientY);
      setZoom(toggleZoom(zoom, px, py, size.w, size.h));
      lastTap.current = null;
    } else {
      lastTap.current = { t: e.timeStamp, x: e.clientX, y: e.clientY };
    }
  };

  const step = (factor: number) => apply(zoomAt(zoom, zoom.scale * factor, 0, 0, size.w, size.h));

  const sideways = figure.rotation === 90 || figure.rotation === 270;
  const btn =
    "flex min-h-11 min-w-11 items-center justify-center rounded-button border border-line bg-surface px-3 text-ink disabled:opacity-50";

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-surface p-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <div className="flex gap-2" role="group" aria-label="확대 조절">
          <button type="button" className={btn} aria-label="축소" disabled={zoom.scale <= MIN_SCALE} onClick={() => step(1 / ZOOM_STEP)}>
            −
          </button>
          <button type="button" className={btn} aria-label="확대" disabled={zoom.scale >= MAX_SCALE} onClick={() => step(ZOOM_STEP)}>
            +
          </button>
          <button type="button" className={btn} disabled={zoom.scale <= MIN_SCALE} onClick={() => setZoom(ZOOM_RESET)}>
            원래 크기
          </button>
        </div>
        <p className="text-caption text-ink-sub" aria-live="polite">
          {Math.round(zoom.scale * 10) / 10}배
        </p>
        {/* 열리면 닫기에 포커스: 확대 조절 전에 바로 닫을 수 있게 */}
        <button type="button" autoFocus className={btn} aria-label="닫기" onClick={onClose}>
          ✕
        </button>
      </div>
      <div
        ref={stage}
        className="relative min-h-0 flex-1 touch-none overflow-hidden bg-white select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          className={`absolute inset-0 flex items-center justify-center ${dragging ? "" : "transition-transform duration-150"}`}
          style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={figure.url}
            alt={figureAlt(figure)}
            draggable={false}
            className="max-w-none object-contain"
            style={{
              // 옆으로 돌린 그림은 가로·세로를 바꿔 그린 뒤 돌려야 화면에 꼭 맞는다
              width: sideways ? size.h : size.w,
              height: sideways ? size.w : size.h,
              transform: figure.rotation ? `rotate(${figure.rotation}deg)` : undefined,
            }}
          />
        </div>
      </div>
      <div className="space-y-1 border-t border-line bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <p id={titleId} className="text-body">
          {figureLine(figure) || figureAlt(figure)}
        </p>
        {!figure.reviewed && <SampleLabel />}
        <p className="text-caption text-ink-sub">두 손가락으로 벌리거나 두 번 탭하면 확대돼요. 확대하면 끌어서 옮길 수 있어요</p>
      </div>
    </div>
  );
}
