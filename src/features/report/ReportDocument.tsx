"use client";
/**
 * 보고서 보기의 머리말(내려받기 줄)과 PDF 보기 (T1.8).
 * `sourceApi`가 있으면(서버 모드) 먼저 `/api/documents/...`에 물어 비공개 버킷의 짧은 서명 URL을 받아 연다.
 * 응답이 없거나 실패하면 저장소 원본 주소(`repoSrc`)로 연다. 로컬 모드는 묻지 않고 바로 원본으로 연다.
 */
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { reportSrcFromResponse } from "@/domain/reportSource";
import { ReportViewerSkeleton } from "./ReportViewer";
import { ReportViewerFromQuery } from "./ReportViewerFromQuery";

function useReportSrc(sourceApi: string | undefined, repoSrc: string): string | null {
  const [resolved, setResolved] = useState<{ api: string; src: string } | null>(null);
  useEffect(() => {
    if (!sourceApi) return;
    let cancelled = false;
    fetch(sourceApi, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((body: unknown) => {
        if (!cancelled) setResolved({ api: sourceApi, src: reportSrcFromResponse(body, repoSrc) });
      });
    return () => {
      cancelled = true;
    };
  }, [sourceApi, repoSrc]);
  if (!sourceApi) return repoSrc;
  return resolved?.api === sourceApi ? resolved.src : null;
}

export function ReportDocument({
  heading,
  repoSrc,
  file,
  sourceApi,
}: {
  heading: ReactNode;
  repoSrc: string;
  file: string;
  sourceApi?: string;
}) {
  const src = useReportSrc(sourceApi, repoSrc);
  return (
    <>
      <header>
        {heading}
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          <a href={src ?? repoSrc} download={file} className="inline-flex min-h-11 items-center text-primary underline-offset-2 hover:underline">
            원본 PDF 내려받기
          </a>
          <p className="text-caption text-ink-sub">출처: KINS OPIS 공개 보고서</p>
        </div>
      </header>
      {src ? (
        <Suspense fallback={<ReportViewerSkeleton />}>
          <ReportViewerFromQuery src={src} />
        </Suspense>
      ) : (
        <ReportViewerSkeleton />
      )}
    </>
  );
}
