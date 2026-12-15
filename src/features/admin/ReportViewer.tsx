"use client";
import { createContext, useContext, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { withPage, type ReportDoc, type ReportLink } from "@/domain/reportViewer";

/** PC(넓은 화면)에서만 좌측 PDF 뷰어를 띄운다. 좁은 화면은 PDF를 새 창 링크로 (UX 5.9, 모바일은 한 단) */
const WIDE = "(min-width: 1024px)";

function subscribe(cb: () => void) {
  const m = window.matchMedia(WIDE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}

function useWide(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

interface Viewer {
  links: ReportLink[];
  wide: boolean;
  jump(doc: ReportDoc, page?: number | null): void;
}

const ViewerContext = createContext<Viewer>({ links: [], wide: false, jump: () => {} });

const tabCls = "inline-flex min-h-11 items-center rounded-button border px-3 text-caption font-semibold";

/**
 * 검수 화면 분할 (T6.3): 좌측 원문 PDF(브라우저 내장 뷰어, #page=N), 우측 생성 콘텐츠.
 * 근거 칩(CitationJump)을 누르면 좌측이 그 쪽으로 이동한다. PDF가 없으면(사건 폴더 모름) 우측만.
 */
export function ReportSplit({ links, children }: { links: ReportLink[]; children: ReactNode }) {
  const wide = useWide();
  const [at, setAt] = useState<{ doc: ReportDoc; page: number | null } | null>(links[0] ? { doc: links[0].doc, page: null } : null);
  const [pageText, setPageText] = useState("");
  const pageId = useId();
  const current = links.find((l) => l.doc === at?.doc) ?? links[0];
  const viewer: Viewer = {
    links,
    wide,
    jump: (doc, page) => {
      if (!links.some((l) => l.doc === doc)) return;
      setAt({ doc, page: page ?? null });
      setPageText(page ? String(page) : "");
    },
  };

  if (links.length === 0 || !current) {
    return (
      <ViewerContext.Provider value={viewer}>
        <p className="mb-3 text-caption text-ink-sub">원문 PDF를 찾지 못했어요(사건 폴더 없음). 근거 쪽은 글자로만 보여요.</p>
        {children}
      </ViewerContext.Provider>
    );
  }

  const src = withPage(current.href, at?.page);
  return (
    <ViewerContext.Provider value={viewer}>
      {wide ? (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-4">
          <section aria-label="원문 PDF" className="sticky top-4 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {links.map((l) => (
                <button
                  key={l.doc}
                  type="button"
                  aria-pressed={l.doc === current.doc}
                  onClick={() => viewer.jump(l.doc, null)}
                  className={`${tabCls} ${l.doc === current.doc ? "border-primary text-primary" : "border-line text-ink-sub"}`}
                >
                  {l.label}
                </button>
              ))}
              <form
                className="flex items-center gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  const n = Number(pageText);
                  viewer.jump(current.doc, Number.isInteger(n) && n > 0 ? n : null);
                }}
              >
                <label htmlFor={pageId} className="text-caption text-ink-sub">
                  쪽
                </label>
                <input
                  id={pageId}
                  inputMode="numeric"
                  value={pageText}
                  onChange={(e) => setPageText(e.target.value)}
                  className="min-h-11 w-16 rounded-button border border-line bg-surface px-2"
                />
                <button type="submit" className={`${tabCls} border-line`}>
                  이동
                </button>
              </form>
              <a href={src} target="_blank" rel="noreferrer" className="ml-auto inline-flex min-h-11 items-center text-caption text-primary">
                새 창 ↗
              </a>
            </div>
            {/* 쪽을 바꿀 때마다 다시 그려야 내장 뷰어가 #page로 이동한다 */}
            <iframe
              key={src}
              src={src}
              title={`원문 PDF: ${current.label}${at?.page ? ` ${at.page}쪽` : ""}`}
              className="h-[calc(100dvh-12rem)] w-full rounded-card border border-line bg-surface"
            />
          </section>
          <div className="min-w-0">{children}</div>
        </div>
      ) : (
        <>
          <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption">
            <span className="text-ink-sub">원문 PDF</span>
            {links.map((l) => (
              <a key={l.doc} href={l.href} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-primary">
                📄 {l.label} ↗
              </a>
            ))}
          </p>
          {children}
        </>
      )}
    </ViewerContext.Provider>
  );
}

const chipCls = "inline-flex min-h-11 items-center rounded-chip border px-2.5 text-caption";

/** 근거 쪽 칩: PC는 좌측 뷰어를 그 쪽으로, 좁은 화면은 새 창으로 그 쪽을 연다. PDF가 없으면 글자만 */
export function CitationJump({ doc, page, children }: { doc: ReportDoc; page?: number | null; children: ReactNode }) {
  const { links, wide, jump } = useContext(ViewerContext);
  const link = links.find((l) => l.doc === doc);
  if (!link) return <span className={`${chipCls} border-line text-ink-sub`}>{children}</span>;
  return (
    <a
      href={withPage(link.href, page)}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => {
        if (!wide) return;
        e.preventDefault();
        jump(doc, page);
      }}
      className={`${chipCls} border-primary/40 bg-primary-soft text-primary hover:border-primary`}
    >
      {children}
    </a>
  );
}
