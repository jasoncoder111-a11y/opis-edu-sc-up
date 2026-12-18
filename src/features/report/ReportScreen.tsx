import Link from "next/link";
import { Suspense } from "react";
import {
  REPORT_DOC_TITLE,
  reportSourceUrl,
  type OpisEvent,
  type ReportDocument,
} from "@/domain/event";
import { RecordGuideAction } from "@/features/guide/RecordGuideAction";
import { formatDate } from "@/features/ui";
import { ReportViewerSkeleton } from "./ReportViewer";
import { ReportViewerFromQuery } from "./ReportViewerFromQuery";

/** 앱 안 보고서 보기 화면 (05_UXUI 사건 상세 원문, 04_TRD `/events/[id]/report/[doc]`) */
export function ReportScreen({
  event,
  document,
  file,
}: {
  event: Pick<OpisEvent, "id" | "eventDate" | "unit" | "title">;
  document: ReportDocument;
  file: string;
}) {
  const src = reportSourceUrl(event, file);
  return (
    <div className="space-y-3">
      {/* 처음 5단계 ③ "사건 상세에서 원문 보기" (09 G3) */}
      <RecordGuideAction action="openedReport" />
      <Link href={`/events/${encodeURIComponent(event.id)}`} className="inline-flex min-h-11 items-center text-caption text-ink-sub">
        ← 사건으로 돌아가기
      </Link>
      <header>
        <p className="text-caption text-ink-sub">
          {formatDate(event.eventDate)} · {event.unit}
        </p>
        <h1 className="mt-1 text-title">{REPORT_DOC_TITLE[document]}</h1>
        <p className="mt-0.5 text-ink-sub">{event.title}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          <a href={src} download={file} className="inline-flex min-h-11 items-center text-primary underline-offset-2 hover:underline">
            원본 PDF 내려받기
          </a>
          <p className="text-caption text-ink-sub">출처: KINS OPIS 공개 보고서</p>
        </div>
      </header>
      <Suspense fallback={<ReportViewerSkeleton />}>
        <ReportViewerFromQuery src={src} />
      </Suspense>
    </div>
  );
}
