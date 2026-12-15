-- RLS 조이기 테스트 (T8.4, 마이그레이션 20261212000020). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 학습자는 사람이 게시한 대상의 AI 출처만 읽고(초안 출처는 못 읽음), 검수자·관리자는 전체를 읽는다.
--       그림(figures) 상태는 관리자만 바꾸고, 검수자는 못 바꾼다(읽기는 그대로).
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception 'RLS 조이기 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;

insert into public.allowed_email_domains (domain) values ('tighten.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000005a1', 'learner@tighten.test'),
  ('00000000-0000-0000-0000-0000000005a2', 'reviewer@tighten.test'),
  ('00000000-0000-0000-0000-0000000005a3', 'admin@tighten.test');
update public.profiles set role = 'reviewer' where id = '00000000-0000-0000-0000-0000000005a2';
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000005a3';

-- 사건: 게시+게시 구조화(e1), 게시+초안 구조화만(e2), 미게시+게시 구조화(e3)
insert into public.events (id, title, unit, event_date, status) values
  ('50000000-0000-0000-0000-000000000001', '게시 사건', '조이기1호기', '2026-02-01', 'published'),
  ('50000000-0000-0000-0000-000000000002', '구조화 초안 사건', '조이기2호기', '2026-02-02', 'published'),
  ('50000000-0000-0000-0000-000000000003', '초안 사건', '조이기3호기', '2026-02-03', 'draft');
insert into public.lessons (event_id, text, status) values
  ('50000000-0000-0000-0000-000000000001', '게시 교훈', 'published'),
  ('50000000-0000-0000-0000-000000000003', '미게시 사건의 게시 교훈', 'published');
insert into public.timeline_items (event_id, seq, description, status) values
  ('50000000-0000-0000-0000-000000000001', 1, '초안 경과', 'draft'),
  ('50000000-0000-0000-0000-000000000002', 1, '초안 경과', 'draft');

-- 시나리오: 게시 사건의 게시(s1)·초안(s2), 미게시 사건의 게시 표시(s3)
insert into public.scenarios (id, event_id, job_mode, title, status) values
  ('51000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 'operator', '게시 시나리오', 'published'),
  ('51000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000001', 'maintenance', '초안 시나리오', 'draft'),
  ('51000000-0000-0000-0000-000000000003', '50000000-0000-0000-0000-000000000003', 'operator', '미게시 사건 시나리오', 'published');

-- 출처 (pipeline/load.py처럼 DB 소유자로 적재)
insert into public.ai_provenance (target_type, target_id, model) values
  ('scenario', '51000000-0000-0000-0000-000000000001', 'm-s1'),
  ('scenario', '51000000-0000-0000-0000-000000000002', 'm-s2'),
  ('scenario', '51000000-0000-0000-0000-000000000003', 'm-s3'),
  ('event_structure', '50000000-0000-0000-0000-000000000001', 'm-e1'),
  ('event_structure', '50000000-0000-0000-0000-000000000002', 'm-e2'),
  ('event_structure', '50000000-0000-0000-0000-000000000003', 'm-e3'),
  ('other', '50000000-0000-0000-0000-000000000001', 'm-other');

-- 그림: 게시 사건의 초안 그림 1장
insert into public.figures (id, event_id, status, source_name) values
  ('52000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 'draft', 'tighten-draft.png');

-- learner: 게시 대상의 출처만 ---------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000005a1');
select pg_temp.assert((select count(*) from public.ai_provenance where model = 'm-s1') = 1, 'learner는 게시 시나리오의 출처를 읽는다');
select pg_temp.assert((select count(*) from public.ai_provenance where model = 'm-e1') = 1, 'learner는 게시 구조화가 있는 게시 사건의 출처를 읽는다');
select pg_temp.assert((select count(*) from public.ai_provenance where model = 'm-s2') = 0, 'learner는 초안 시나리오의 출처를 못 읽는다');
select pg_temp.assert((select count(*) from public.ai_provenance where model = 'm-s3') = 0, 'learner는 미게시 사건 시나리오의 출처를 못 읽는다');
select pg_temp.assert((select count(*) from public.ai_provenance where model = 'm-e2') = 0, 'learner는 구조화 초안만 있는 사건의 출처를 못 읽는다');
select pg_temp.assert((select count(*) from public.ai_provenance where model = 'm-e3') = 0, 'learner는 미게시 사건의 구조화 출처를 못 읽는다');
select pg_temp.assert((select count(*) from public.ai_provenance where model = 'm-other') = 0, 'learner는 알 수 없는 대상의 출처를 못 읽는다');
-- 그림 상태를 못 바꾼다
update public.figures set status = 'published' where id = '52000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.assert((select status from public.figures where id = '52000000-0000-0000-0000-000000000001') = 'draft', 'learner는 그림을 게시할 수 없다');

-- reviewer: 출처는 전체, 그림 쓰기는 불가 ---------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000005a2');
select pg_temp.assert((select count(*) from public.ai_provenance where model like 'm-%') = 7, 'reviewer는 출처를 모두 읽는다');
select pg_temp.assert((select count(*) from public.figures where id = '52000000-0000-0000-0000-000000000001') = 1, 'reviewer는 초안 그림을 읽는다(읽기 그대로)');
update public.figures set status = 'published', qa_status = 'passed' where id = '52000000-0000-0000-0000-000000000001';
delete from public.figures where id = '52000000-0000-0000-0000-000000000001';
do $$ begin
  insert into public.figures (event_id, status, source_name)
    values ('50000000-0000-0000-0000-000000000001', 'published', 'tighten-reviewer.png');
  raise exception 'RLS 조이기 테스트 실패: reviewer가 그림을 넣을 수 있으면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;
select pg_temp.assert((select status from public.figures where id = '52000000-0000-0000-0000-000000000001') = 'draft', 'reviewer는 그림을 게시할 수 없다');
select pg_temp.assert((select qa_status from public.figures where id = '52000000-0000-0000-0000-000000000001') = 'pending', 'reviewer는 그림 검수 상태를 바꿀 수 없다');

-- admin: 출처는 전체, 그림 게시 가능 ---------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000005a3');
select pg_temp.assert((select count(*) from public.ai_provenance where model like 'm-%') = 7, 'admin은 출처를 모두 읽는다');
update public.figures set status = 'published', qa_status = 'passed' where id = '52000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.assert((select status from public.figures where id = '52000000-0000-0000-0000-000000000001') = 'published', 'admin은 그림을 게시한다');

-- 게시 뒤 learner는 그 그림을 읽는다 (읽기 정책 그대로)
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000005a1');
select pg_temp.assert((select count(*) from public.figures where id = '52000000-0000-0000-0000-000000000001') = 1, 'learner는 게시된 그림을 읽는다');
reset role;

rollback;
\o
\echo 'RLS 조이기 테스트 통과'
