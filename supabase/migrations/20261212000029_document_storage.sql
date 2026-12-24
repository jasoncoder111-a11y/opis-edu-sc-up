-- 원문 PDF 저장: 비공개 Storage 버킷 documents (T1.8, 04_TRD 5절 "documents Storage: 게시된 사건만 서명 URL")
-- 순서: 026(#259)·027(#273)·028(#293) 초안 뒤. 이 파일은 그 셋과 겹치는 표·정책이 없어 먼저 적용돼도 된다.
--
-- 객체 이름(키)은 `<documents.event_id>/<documents.kind>.pdf` (예: 3f…/investigation.pdf).
--   documents.storage_path(`reports/<연도>/<폴더>/<폴더>_조사보고서.pdf`)를 그대로 키로 쓰지 않는 이유:
--   Storage 키는 영문·숫자·일부 기호만 받는다(한글 불가). 그림(007)도 같은 이유로 영문 키를 쓴다.
--   storage_path는 저장소 원본 위치로 그대로 두고, 올리기 스크립트(scripts/import_documents.py)가 그 파일을 이 키로 올린다.
-- 읽기(= 서명 URL 발급): 같은 키의 documents 행이 보이는 로그인 사용자만. documents RLS(005 documents_read)가 그대로 적용돼
--   학습자는 게시된 사건(events.status='published')의 문서만, 스태프(검수자·관리자)는 전체.
--   서명 URL은 서버(src/adapters/supabase/documents.ts)가 사용자 세션으로 짧게(10분) 만든다. 서비스 롤 키는 쓰지 않는다.
-- 넣기·바꾸기·지우기 정책은 두지 않는다 → 앱에서는 못 쓰고, 올리기는 service_role(RLS 우회)만.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 52428800, array['application/pdf'])
on conflict (id) do nothing;

create policy documents_objects_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'documents'
    and exists (
      select 1 from public.documents d
      where storage.objects.name = d.event_id::text || '/' || d.kind || '.pdf'
    )
  );

-- 올리기 스크립트(service_role)가 문서 목록을 읽는다 (008이 events만 열어 둠). 읽기만.
grant select on public.documents to service_role;
