"use client";
import { useSearchParams } from "next/navigation";
import { parseReportPage } from "@/domain/event";
import { ReportViewer, type ReportViewerProps } from "./ReportViewer";

/** 주소의 `?page=`를 읽어 보고서 보기에 넘긴다 (useSearchParams라 Suspense 안에 둔다) */
export function ReportViewerFromQuery(props: Omit<ReportViewerProps, "page">) {
  const page = parseReportPage(useSearchParams().get("page"));
  return <ReportViewer key={props.src} {...props} page={page} />;
}
