import Link from "next/link";
import {
  REPORT_DOC_TITLE,
  reportSourceUrl,
  type OpisEvent,
  type ReportDocument as ReportDocumentKind,
} from "@/domain/event";
import { formatDate } from "@/features/ui";
import { ReportDocument } from "./ReportDocument";

/**
 * 앱 안 보고서 보기 화면 (05_UXUI 사건 상세 원문, 04_TRD `/events/[id]/report/[doc]`).
 * `sourceApi`(서버 모드)가 있으면 비공개 버킷 documents의 서명 URL로, 없거나 실패하면 저장소 원본으로 연다 (T1.8).
 */
export function ReportScreen({
  event,
  document,
  file,
  sourceApi,
}: {
  event: Pick<OpisEvent, "id" | "eventDate" | "unit" | "title">;
  document: ReportDocumentKind;
  file: string;
  sourceApi?: string;
}) {
  return (
    <div className="space-y-3">
      <Link href={`/events/${encodeURIComponent(event.id)}`} className="inline-flex min-h-11 items-center text-caption text-ink-sub">
        ← 사건으로 돌아가기
      </Link>
      <ReportDocument
        repoSrc={reportSourceUrl(event, file)}
        file={file}
        sourceApi={sourceApi}
        heading={
          <>
            <p className="text-caption text-ink-sub">
              {formatDate(event.eventDate)} · {event.unit}
            </p>
            <h1 className="mt-1 text-title">{REPORT_DOC_TITLE[document]}</h1>
            <p className="mt-0.5 text-ink-sub">{event.title}</p>
          </>
        }
      />
    </div>
  );
}
