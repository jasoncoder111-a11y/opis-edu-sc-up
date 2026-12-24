/**
 * 원문 PDF 서명 URL (T1.8). 비공개 버킷 `documents`의 객체를 사용자 세션으로 서명한다(서비스 롤 키 안 씀).
 * Storage 정책(029)과 documents·events RLS 때문에 학습자는 게시된 사건의 문서만, 스태프는 전체를 서명받는다.
 * 결과를 어떻게 쓸지(저장소 원본 대체)는 domain/reportSource의 pickReportSource가 정한다.
 */
import { DOCUMENT_URL_TTL_SECONDS, documentObjectKey, type SignedDocument } from "@/domain/reportSource";
import type { ReportDocument } from "@/domain/event";
import { createSupabaseServer } from "./server";

const BUCKET = "documents";

/** 사건 폴더(`YYYY-MM-DD_호기` = events.source_folder)·문서 종류 → 서명 결과 */
export async function signReportDocument(folder: string, kind: ReportDocument): Promise<SignedDocument> {
  const supabase = await createSupabaseServer();
  if (!supabase) return { kind: "hidden" };
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return { kind: "hidden" };

  const { data: event } = await supabase.from("events").select("id").eq("source_folder", folder).maybeSingle();
  if (!event) return { kind: "hidden" };
  const { data: doc } = await supabase
    .from("documents")
    .select("event_id, kind")
    .eq("event_id", event.id)
    .eq("kind", kind)
    .maybeSingle();
  if (!doc) return { kind: "hidden" };

  const { data: signed, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(documentObjectKey(doc.event_id as string, kind), DOCUMENT_URL_TTL_SECONDS);
  return !error && signed?.signedUrl ? { kind: "signed", url: signed.signedUrl } : { kind: "missing" };
}
