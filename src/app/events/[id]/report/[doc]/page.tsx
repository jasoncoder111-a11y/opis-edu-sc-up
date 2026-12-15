import { notFound } from "next/navigation";
import { contentReader } from "@/composition";
import { isReportDocument, REPORT_DOCUMENTS, REPORT_DOC_TITLE } from "@/domain/event";
import { sourceFile } from "@/domain/provenance";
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
  return <ReportScreen event={r.event} document={r.doc} file={r.file} />;
}
