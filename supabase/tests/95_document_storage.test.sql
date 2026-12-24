-- 원문 PDF 버킷 테스트 (T1.8, 마이그레이션 20261212000029). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 버킷은 비공개·PDF만. 학습자는 게시된 사건의 문서 객체만 읽고(= 서명 URL 발급), 미게시 사건 문서는 못 읽는다.
--       검수자·관리자는 전체. 비로그인(anon)은 못 읽는다. documents 행이 없는 키, 다른 버킷은 열리지 않는다.
--       학습자는 올리거나 바꾸거나 지우지 못한다. 올리기 스크립트(service_role)는 문서 목록을 읽는다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '원문 버킷 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;

select pg_temp.assert((select public = false from storage.buckets where id = 'documents'), 'documents 버킷은 비공개');
select pg_temp.assert((select allowed_mime_types = array['application/pdf'] from storage.buckets where id = 'documents'), 'documents 버킷은 PDF만');

insert into public.allowed_email_domains (domain) values ('docs.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000009a1', 'learner@docs.test'),
  ('00000000-0000-0000-0000-0000000009b1', 'reviewer@docs.test'),
  ('00000000-0000-0000-0000-0000000009c1', 'admin@docs.test');
update public.profiles set role = 'reviewer' where id = '00000000-0000-0000-0000-0000000009b1';
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000009c1';

insert into public.events (id, source_folder, event_date, unit, title, status) values
  ('95000000-0000-0000-0000-0000000000e1', 'docs-test-published', '2025-09-19', '시험1호기', '게시 사건', 'published'),
  ('95000000-0000-0000-0000-0000000000e2', 'docs-test-draft', '2025-09-20', '시험2호기', '미게시 사건', 'draft');
insert into public.documents (event_id, kind, storage_path) values
  ('95000000-0000-0000-0000-0000000000e1', 'investigation', 'reports/2025/docs-test-published/docs-test-published_조사보고서.pdf'),
  ('95000000-0000-0000-0000-0000000000e1', 'grade', 'reports/2025/docs-test-published/docs-test-published_등급평가.pdf'),
  ('95000000-0000-0000-0000-0000000000e2', 'investigation', 'reports/2025/docs-test-draft/docs-test-draft_조사보고서.pdf');

insert into storage.buckets (id, name, public) values ('documents-other-test', 'documents-other-test', false);
insert into storage.objects (bucket_id, name) values
  ('documents', '95000000-0000-0000-0000-0000000000e1/investigation.pdf'),
  ('documents', '95000000-0000-0000-0000-0000000000e1/grade.pdf'),
  ('documents', '95000000-0000-0000-0000-0000000000e2/investigation.pdf'),
  ('documents', '95000000-0000-0000-0000-0000000000e2/grade.pdf'),        -- documents 행 없음
  ('documents', 'reports/2025/docs-test-published/a.pdf'),                 -- 키 규칙 밖
  ('documents-other-test', '95000000-0000-0000-0000-0000000000e1/investigation.pdf');

-- 학습자: 게시 사건 문서 2개만 ------------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000009a1');
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'documents') = 2, '학습자는 게시 사건 문서 객체만 읽는다');
select pg_temp.assert(not exists (select 1 from storage.objects where name like '95000000-0000-0000-0000-0000000000e2/%'),
  '학습자는 미게시 사건 문서 객체를 못 읽는다');
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'documents-other-test') = 0,
  'documents 정책은 다른 버킷을 열지 않는다');

-- 쓰기 정책 없음 → 보이는 행도 바꾸거나 지울 수 없다
do $$
declare n int;
begin
  update storage.objects set name = 'hacked.pdf' where bucket_id = 'documents';
  get diagnostics n = row_count;
  if n <> 0 then raise exception '원문 버킷 테스트 실패: 학습자는 문서 객체를 바꾸지 못한다'; end if;
  delete from storage.objects where bucket_id = 'documents';
  get diagnostics n = row_count;
  if n <> 0 then raise exception '원문 버킷 테스트 실패: 학습자는 문서 객체를 지우지 못한다'; end if;
end $$;

do $$
begin
  insert into storage.objects (bucket_id, name) values ('documents', '95000000-0000-0000-0000-0000000000e2/grade.pdf');
  raise exception '원문 버킷 테스트 실패: 학습자는 documents에 올리지 못한다';
exception when insufficient_privilege then null;
end $$;

-- 사건을 게시 취소하면 학습자에게 바로 닫힌다 (정책이 events 상태를 그때그때 읽는다)
reset role;
update public.events set status = 'review' where id = '95000000-0000-0000-0000-0000000000e1';
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000009a1');
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'documents') = 0, '게시 취소된 사건 문서는 학습자에게 닫힌다');
reset role;
update public.events set status = 'published' where id = '95000000-0000-0000-0000-0000000000e1';

-- 검수자·관리자: documents 행이 있는 객체 전체 (미게시 포함) ------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000009b1');
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'documents') = 3, '검수자는 미게시 사건 문서도 읽는다');
select pg_temp.login('00000000-0000-0000-0000-0000000009c1');
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'documents') = 3, '관리자는 미게시 사건 문서도 읽는다');
select pg_temp.assert(not exists (select 1 from storage.objects where name in
  ('95000000-0000-0000-0000-0000000000e2/grade.pdf', 'reports/2025/docs-test-published/a.pdf')),
  'documents 행이 없는 키는 관리자에게도 열리지 않는다');
reset role;

-- 비로그인 -----------------------------------------------------------
set local role anon;
select pg_temp.login('');
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'documents') = 0, '비로그인(anon)은 문서 객체를 못 읽는다');
reset role;

-- 올리기 스크립트(service_role): 문서 목록 읽기 ---------------------------
set local role service_role;
select pg_temp.assert((select count(*) from public.documents where event_id::text like '95000000-%') = 3, 'service_role은 문서 목록을 읽는다');
reset role;

rollback;
