import { notFound } from "next/navigation";
import { contentReader } from "@/composition";
import { serverMode } from "@/composition.server";
import { isReportDocument, REPORT_DOCUMENTS, REPORT_DOC_TITLE } from "@/domain/event";
import { sourceFile } from "@/domain/provenance";
import { reportSourceApiHref } from "@/domain/reportSource";
import { ReportScreen } from "@/features/report/ReportScreen";

/** 사건마다 있는 원문(조사보고서·등급평가)만 미리 만든다. 없는 종류·사건은 404 */
export async function generateStaticParams() {
  const events = await contentReader.listEvents();
  return events.flatMap((e) =>
    REPORT_DOCUMENTS.filter((d) => sourceFile(e.files, d)).map((doc) => ({ id: e.id, doc })),
  );
}

async function load(params: PageProps<"/events/[id]/report/[doc]">["params"]) {
  const { id, doc } = await params;
  if (!isReportDocument(doc)) return null;
  const event = await contentReader.getEvent(decodeURIComponent(id));
  const file = event && sourceFile(event.files, doc);
  return event && file ? { event, doc, file } : null;
}

export async function generateMetadata({ params }: PageProps<"/events/[id]/report/[doc]">) {
  const r = await load(params);
  return r ? { title: `${REPORT_DOC_TITLE[r.doc]} · ${r.event.title}` } : {};
}

export default async function ReportPage({ params }: PageProps<"/events/[id]/report/[doc]">) {
  const r = await load(params);
  if (!r) notFound();
  // 서버 모드: 비공개 버킷 서명 URL을 먼저 물어본다(T1.8). 로컬 모드: 저장소 원본 그대로
  const sourceApi = serverMode === "supabase" ? reportSourceApiHref(r.event.id, r.doc) : undefined;
  return <ReportScreen event={r.event} document={r.doc} file={r.file} sourceApi={sourceApi} />;
}
