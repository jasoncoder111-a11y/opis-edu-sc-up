-- 검수 화면 내용 고치기 테스트 (T6.3, 마이그레이션 20261212000023). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 스태프만 edit_content로 정해진 내용 열을 고치고, 고칠 때마다 reviews에 'edit' 1행(이전·새 값)이 남는다.
--       같은 값이면 아무것도 안 하고, 목록 밖 열(status 등)·학습자·비로그인은 거절, 게시 상태는 그대로다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '내용 고치기 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;

insert into public.allowed_email_domains (domain) values ('edit.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000007a1', 'rev@edit.test'),
  ('00000000-0000-0000-0000-0000000007a2', 'learner@edit.test');
update public.profiles set role = 'reviewer' where id = '00000000-0000-0000-0000-0000000007a1';

insert into public.events (id, source_folder, event_date, unit, title, status) values
  ('70000000-0000-0000-0000-0000000000e1', 'edit-test-e1', '2025-04-01', '편집1호기', '편집 사건', 'published');
insert into public.scenarios (id, event_id, job_mode, title, status, reviewed_at) values
  ('71000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000e1', 'operator', '편집 시나리오', 'published', now());
insert into public.scenes (id, scenario_id, seq, narrative, status) values
  ('72000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', 1, '장면 원문', 'published');
insert into public.choices (id, scene_id, label, is_best, citations, evidence, status) values
  ('73000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', 'A', true,
   '[{"document":"investigation","page":3}]', '{"발췌"}', 'published');
insert into public.timeline_items (id, event_id, seq, description, source_page, status) values
  ('74000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000e1', 1, '경과', null, 'review');

-- 학습자: 함수 안에서 거절 ------------------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000007a2');
do $$ begin
  perform public.edit_content('scenes', '72000000-0000-0000-0000-000000000001', 'narrative', to_jsonb('몰래'::text));
  raise exception '내용 고치기 테스트 실패: 학습자가 고치면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- 비로그인: 실행 권한이 없다 ---------------------------------------------
set local role anon;
select pg_temp.login('');
do $$ begin
  perform public.edit_content('scenes', '72000000-0000-0000-0000-000000000001', 'narrative', to_jsonb('몰래'::text));
  raise exception '내용 고치기 테스트 실패: 비로그인이 고치면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;
select pg_temp.assert((select narrative from public.scenes where id = '72000000-0000-0000-0000-000000000001') = '장면 원문', '거절 뒤 그대로');

-- 검수자: 글·목록·인용·쪽을 고친다 -------------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000007a1');
select pg_temp.assert(public.edit_content('scenes', '72000000-0000-0000-0000-000000000001', 'narrative', to_jsonb('장면 고침'::text)), '서술 고침');
select pg_temp.assert(public.edit_content('choices', '73000000-0000-0000-0000-000000000001', 'evidence', '["발췌 1", "발췌 2"]'), '발췌 목록 고침');
select pg_temp.assert(public.edit_content('choices', '73000000-0000-0000-0000-000000000001', 'citations',
  '[{"document":"investigation","page":4}]'), '인용 쪽 고침');
select pg_temp.assert(public.edit_content('timeline_items', '74000000-0000-0000-0000-000000000001', 'source_page', '7'), '타임라인 쪽 고침');
-- 같은 값이면 false, 기록 없음
select pg_temp.assert(not public.edit_content('scenes', '72000000-0000-0000-0000-000000000001', 'narrative', to_jsonb('장면 고침'::text)), '같은 값은 그대로');
-- 목록 밖 열(게시 상태 등)은 거절
do $$ begin
  perform public.edit_content('scenes', '72000000-0000-0000-0000-000000000001', 'status', to_jsonb('draft'::text));
  raise exception '내용 고치기 테스트 실패: status는 고칠 수 없어야 한다';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.edit_content('scenarios', '71000000-0000-0000-0000-000000000001', 'reviewed_at', to_jsonb(now()));
  raise exception '내용 고치기 테스트 실패: reviewed_at은 고칠 수 없어야 한다';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.edit_content(null, '72000000-0000-0000-0000-000000000001', 'narrative', to_jsonb('x'::text));
  raise exception '내용 고치기 테스트 실패: 표 없이 고치면 안 된다';
exception when invalid_parameter_value then null; end $$;
-- 없는 행
do $$ begin
  perform public.edit_content('lessons', '79999999-0000-0000-0000-000000000001', 'text', to_jsonb('x'::text));
  raise exception '내용 고치기 테스트 실패: 없는 행이면 안 된다';
exception when no_data_found then null; end $$;
reset role;

select pg_temp.assert((select narrative from public.scenes where id = '72000000-0000-0000-0000-000000000001') = '장면 고침', '서술 반영');
select pg_temp.assert((select evidence from public.choices where id = '73000000-0000-0000-0000-000000000001') = array['발췌 1', '발췌 2'], '발췌 반영');
select pg_temp.assert((select citations from public.choices where id = '73000000-0000-0000-0000-000000000001')
  = '[{"document":"investigation","page":4}]'::jsonb, '인용 반영');
select pg_temp.assert((select source_page from public.timeline_items where id = '74000000-0000-0000-0000-000000000001') = 7, '쪽 반영');
-- 게시 상태·사람 검수 시각은 그대로
select pg_temp.assert((select status from public.scenes where id = '72000000-0000-0000-0000-000000000001') = 'published', '장면 게시 유지');
select pg_temp.assert((select reviewed_at is not null and status = 'published' from public.scenarios
  where id = '71000000-0000-0000-0000-000000000001'), '시나리오 게시·검수 시각 유지');

-- 기록: 시나리오 단위 3행, 사건 구조화 단위 1행, 모두 검수자·'edit'
select pg_temp.assert((select count(*) from public.reviews where target_type = 'scenario'
  and target_id = '71000000-0000-0000-0000-000000000001' and decision = 'edit'
  and reviewer_id = '00000000-0000-0000-0000-0000000007a1') = 3, '시나리오 고친 기록 3행');
select pg_temp.assert((select count(*) from public.reviews where target_type = 'event_structure'
  and target_id = '70000000-0000-0000-0000-0000000000e1' and decision = 'edit' and reason_code = 'timeline_items.source_page') = 1,
  '구조화 고친 기록 1행');
select pg_temp.assert((select comment::jsonb from public.reviews where reason_code = 'scenes.narrative'
  and target_id = '71000000-0000-0000-0000-000000000001')
  = jsonb_build_object('id', '72000000-0000-0000-0000-000000000001', 'before', '장면 원문', 'after', '장면 고침'), '이전·새 값 기록');

rollback;
\o
\echo '내용 고치기 테스트 통과'
