"use client";
/**
 * 원문 PDF 보기 (pdf.js). 모든 쪽을 화면 너비에 맞춰 위에서 아래로 이어 붙이고, 화면 가까이 온 쪽만 그린다.
 * - 안드로이드 크롬은 PDF를 페이지 안에서 보여 주지 못해 브라우저 내장 뷰어 대신 캔버스로 그린다.
 * - pdf.js는 이 화면에서만 동적 import로 불러온다 (홈·라이브러리 번들에 넣지 않는다, T8.3).
 * - 작업자(worker)·wasm 디코더는 scripts/copy-pdfjs.mjs가 public/pdfjs/에 복사한 정적 파일.
 * - 쪽 자리는 처음부터 원래 비율로 잡아 두어, 그림이 늦게 그려져도 스크롤 위치가 흔들리지 않는다.
 * 관리자 검수 화면 등에서도 `src`(PDF 주소)와 `page`만 넘겨 다시 쓸 수 있다.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist/legacy/build/pdf.mjs";

const WORKER_SRC = "/pdfjs/pdf.worker.min.mjs";
const WASM_URL = "/pdfjs/wasm/";
/** 고해상도 화면도 2배까지만 (메모리 절약) */
const MAX_PIXEL_RATIO = 2;
/** 캔버스 한 장의 최대 픽셀 수 (약 16MB). iOS 사파리 캔버스 한도보다 넉넉히 작게 */
const MAX_CANVAS_AREA = 4_000_000;
/** 화면 위아래로 이만큼(화면 높이 비율) 가까이 오면 그리고, 벗어나면 캔버스를 비운다 */
const NEAR_MARGIN = "150% 0px";

type PageSize = { w: number; h: number };
type LoadState =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; doc: PDFDocumentProxy; sizes: PageSize[] };

export interface ReportViewerProps {
  /** PDF 주소 (CORS 허용 또는 같은 출처) */
  src: string;
  /** 열자마자 보여 줄 쪽 (1부터, 쪽 수를 넘으면 마지막 쪽) */
  page?: number;
  /** 실패 시 안내에 함께 보이는 원본 내려받기 주소. 없으면 `src` */
  downloadHref?: string;
}

export function ReportViewer({ src, page = 1, downloadHref }: ReportViewerProps) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | undefined;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc = WORKER_SRC;
        const task = pdfjs.getDocument({ url: src, wasmUrl: WASM_URL });
        destroy = () => void task.destroy();
        if (cancelled) return destroy();
        const doc = await task.promise;
        // 모든 쪽의 크기를 먼저 읽어 자리를 원래 비율로 잡는다 (쪽 사전만 읽어 가볍다)
        const sizes = await Promise.all(
          Array.from({ length: doc.numPages }, (_, i) =>
            doc.getPage(i + 1).then((p) => {
              const v = p.getViewport({ scale: 1 });
              return { w: v.width, h: v.height };
            }),
          ),
        );
        if (!cancelled) setState({ kind: "ready", doc, sizes });
      } catch {
        if (!cancelled) setState({ kind: "error" });
      }
    })();
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [src, attempt]);

  const retry = () => {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  };

  if (state.kind === "loading") return <ReportViewerSkeleton />;
  if (state.kind === "error") {
    return (
      <div role="alert" className="rounded-card border border-line bg-surface p-4">
        <p className="font-semibold">보고서를 불러오지 못했어요</p>
        <p className="mt-1 text-ink-sub">인터넷 연결을 확인하고 다시 시도해 주세요. 원본 PDF를 내려받아 볼 수도 있어요.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={retry}
            className="inline-flex min-h-12 items-center rounded-button bg-primary px-5 font-semibold text-on-primary"
          >
            다시 시도
          </button>
          <a
            href={downloadHref ?? src}
            className="inline-flex min-h-12 items-center rounded-button border border-line bg-surface px-5 font-semibold"
          >
            원본 PDF 내려받기
          </a>
        </div>
      </div>
    );
  }
  return <PageColumn doc={state.doc} sizes={state.sizes} page={page} />;
}

/** 불러오는 동안: A4 비율 자리 두 장 (모션 줄이기면 깜박이지 않는다) */
export function ReportViewerSkeleton() {
  return (
    <div className="-mx-4 space-y-3" role="status" aria-live="polite">
      <p className="px-4 text-caption text-ink-sub">보고서를 불러오는 중…</p>
      {[0, 1].map((i) => (
        <div key={i} aria-hidden className="aspect-[210/297] w-full bg-line motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

function PageColumn({ doc, sizes, page }: { doc: PDFDocumentProxy; sizes: PageSize[]; page: number }) {
  const total = sizes.length;
  const columnRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState<1 | 2>(1);
  const [current, setCurrent] = useState(Math.min(Math.max(page, 1), total));
  const currentRef = useRef(current);
  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  // 화면(열) 너비. 회전·창 크기 변경에 맞춰 다시 그린다
  useEffect(() => {
    const el = columnRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scrollToPage = useCallback((n: number) => {
    const el = columnRef.current?.querySelector<HTMLElement>(`[data-page="${n}"]`);
    // 모션 줄이기와 상관없이 즉시 이동 (부드러운 스크롤을 쓰지 않는다)
    el?.scrollIntoView({ block: "start" });
  }, []);

  // 열 때·주소의 쪽이 바뀔 때 그 쪽으로 (자리가 원래 비율이라 그리기 전에 옮겨도 위치가 맞다).
  // 1쪽이면 머리말(사건으로 돌아가기·내려받기)이 보이도록 그대로 둔다
  useEffect(() => {
    if (page > 1) scrollToPage(Math.min(page, total));
  }, [page, total, scrollToPage]);

  // 확대를 바꾸면 보던 쪽을 그대로
  const firstZoom = useRef(true);
  useEffect(() => {
    if (firstZoom.current) {
      firstZoom.current = false;
      return;
    }
    scrollToPage(currentRef.current);
  }, [zoom, scrollToPage]);

  return (
    <div className="-mx-4">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line bg-bg/95 px-4 py-1.5 backdrop-blur">
        <p className="text-caption text-ink-sub" aria-live="off">
          <span className="font-semibold text-ink">{current}</span> / 총 {total}쪽
        </p>
        <button
          type="button"
          aria-pressed={zoom === 2}
          onClick={() => setZoom((z) => (z === 1 ? 2 : 1))}
          className="inline-flex min-h-11 items-center rounded-chip border border-line bg-surface px-3 text-caption"
        >
          {zoom === 1 ? "2배로 보기" : "화면 너비로"}
        </button>
      </div>
      <div className="overflow-x-auto">
        <div ref={columnRef} className="space-y-2 py-2" style={{ width: `${zoom * 100}%` }}>
          {sizes.map((size, i) => (
            <PdfPage key={i + 1} doc={doc} num={i + 1} size={size} width={width} onCurrent={setCurrent} />
          ))}
        </div>
      </div>
    </div>
  );
}

function PdfPage({
  doc,
  num,
  size,
  width,
  onCurrent,
}: {
  doc: PDFDocumentProxy;
  num: number;
  size: PageSize;
  width: number;
  onCurrent: (n: number) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const nearIo = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: NEAR_MARGIN });
    // 화면 가운데 선을 지나는 쪽 = 지금 보는 쪽
    const currentIo = new IntersectionObserver(([e]) => e.isIntersecting && onCurrent(num), {
      rootMargin: "-50% 0px -50% 0px",
    });
    nearIo.observe(el);
    currentIo.observe(el);
    return () => {
      nearIo.disconnect();
      currentIo.disconnect();
    };
  }, [num, onCurrent]);

  // 가까우면 그린다. 너비가 바뀌면 다시 그린다
  useEffect(() => {
    if (!near || width === 0) return;
    let cancelled = false;
    let task: RenderTask | undefined;
    doc
      .getPage(num)
      .then((p) => {
        if (cancelled || !canvasRef.current) return;
        const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
        let scale = (width * ratio) / size.w;
        const area = size.w * scale * size.h * scale;
        if (area > MAX_CANVAS_AREA) scale *= Math.sqrt(MAX_CANVAS_AREA / area);
        const viewport = p.getViewport({ scale });
        const canvas = canvasRef.current;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        task = p.render({ canvas, viewport });
        return task.promise;
      })
      .catch(() => {
        // 취소(스크롤로 벗어남)·그리기 실패는 자리만 남긴다
      });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, num, size, width, near]);

  // 멀어지면 캔버스를 비우고 쪽 자원을 풀어 메모리를 아낀다 (긴 보고서 대비)
  useEffect(() => {
    if (near) return;
    const c = canvasRef.current;
    if (c && c.width > 0) {
      c.width = 0;
      c.height = 0;
      doc.getPage(num).then((p) => p.cleanup(), () => {});
    }
  }, [near, doc, num]);

  return (
    <div
      ref={boxRef}
      data-page={num}
      // 종이는 테마와 상관없이 흰색 (pdf.js도 흰 바탕으로 그린다)
      className="relative w-full scroll-mt-14 bg-white shadow-card"
      style={{ aspectRatio: `${size.w} / ${size.h}` }}
    >
      <span aria-hidden className="absolute inset-0 flex items-center justify-center text-caption text-gray-500">
        {num}쪽
      </span>
      <canvas ref={canvasRef} role="img" aria-label={`${num}쪽`} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
