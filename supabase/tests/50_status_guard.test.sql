-- 게시 상태 가드 테스트 (T8.4, 마이그레이션 20261212000021). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 검수자·관리자가 여덟 표의 status(시나리오는 reviewed_at도)를 직접 바꾸면 거절되고,
--       review_scenario·review_structure 검수 함수로는 그대로 게시·내린다.
--       사건 상태는 관리자만 직접 바꾸고 reviews에 기록이 남는다. 상태가 아닌 열의 스태프 편집과
--       DB 소유자(적재 pipeline/load.py) 갱신은 그대로 된다. 로그인 사용자는 콘텐츠 표에 넣거나 지우지 못한다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '상태 가드 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;

-- 직접 실행한 SQL이 권한 오류(42501)로 거절되는지
create function pg_temp.refused(q text) returns boolean language plpgsql as
$$ begin execute q; return false; exception when insufficient_privilege then return true; end $$;

insert into public.allowed_email_domains (domain) values ('guard.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000006a1', 'boss@guard.test'),
  ('00000000-0000-0000-0000-0000000006a2', 'rev@guard.test');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000006a1';
update public.profiles set role = 'reviewer' where id = '00000000-0000-0000-0000-0000000006a2';

insert into public.events (id, source_folder, event_date, unit, title, status) values
  ('60000000-0000-0000-0000-0000000000e1', 'guard-test-e1', '2025-03-01', '가드1호기', '가드 사건', 'draft');
insert into public.scenarios (id, event_id, job_mode, title, status) values
  ('61000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-0000000000e1', 'operator', '가드 시나리오', 'review');
insert into public.scenes (id, scenario_id, seq, narrative, status) values
  ('62000000-0000-0000-0000-000000000001', '61000000-0000-0000-0000-000000000001', 1, '장면', 'review');
insert into public.choices (id, scene_id, label, is_best, status) values
  ('63000000-0000-0000-0000-000000000001', '62000000-0000-0000-0000-000000000001', 'A', true, 'review');
insert into public.timeline_items (event_id, seq, description, status) values
  ('60000000-0000-0000-0000-0000000000e1', 1, '경과', 'review');
insert into public.causes (event_id, level, description, analyst, status) values
  ('60000000-0000-0000-0000-0000000000e1', 'direct', '원인', 'kins', 'review');
insert into public.actions (event_id, term, description, status) values
  ('60000000-0000-0000-0000-0000000000e1', 'short', '조치', 'review');
insert into public.lessons (event_id, text, status) values
  ('60000000-0000-0000-0000-0000000000e1', '교훈', 'review');

-- 검수자: 여덟 표 모두 상태 직접 변경 거절 ---------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000006a2');
select pg_temp.assert(pg_temp.refused(format('update public.%I set status = %L', t, 'published')), '검수자 직접 게시 거절: ' || t)
  from unnest(array['events','scenarios','scenes','choices','timeline_items','causes','actions','lessons']) t;
select pg_temp.assert(pg_temp.refused($q$update public.scenarios set reviewed_at = now() where id = '61000000-0000-0000-0000-000000000001'$q$),
  '검수자가 사람 검수 시각을 직접 못 쓴다');
-- 상태가 아닌 열은 고친다 (같은 값으로 status를 다시 써도 바뀐 것이 아니라 통과)
update public.timeline_items set description = '경과(고침)' where event_id = '60000000-0000-0000-0000-0000000000e1';
update public.events set title = '가드 사건(고침)' where id = '60000000-0000-0000-0000-0000000000e1';
update public.choices set label = 'A(고침)', status = 'review' where id = '63000000-0000-0000-0000-000000000001';
-- 넣기·지우기는 표 권한이 없다
select pg_temp.assert(pg_temp.refused($q$insert into public.lessons (event_id, text, status)
  values ('60000000-0000-0000-0000-0000000000e1', '몰래 교훈', 'published')$q$), '검수자는 콘텐츠 행을 넣지 못한다');
select pg_temp.assert(pg_temp.refused($q$delete from public.lessons$q$), '검수자는 콘텐츠 행을 지우지 못한다');
reset role;
select pg_temp.assert((select count(*) from public.reviews where target_id in
  ('60000000-0000-0000-0000-0000000000e1', '61000000-0000-0000-0000-000000000001')) = 0, '거절된 변경은 기록이 없다');
select pg_temp.assert((select description from public.timeline_items where event_id = '60000000-0000-0000-0000-0000000000e1') = '경과(고침)', '스태프 내용 편집(타임라인)');
select pg_temp.assert((select title || '/' || status from public.events where id = '60000000-0000-0000-0000-0000000000e1') = '가드 사건(고침)/draft', '스태프 내용 편집(사건), 상태는 그대로');
select pg_temp.assert((select label from public.choices where id = '63000000-0000-0000-0000-000000000001') = 'A(고침)', '스태프 내용 편집(선택지)');
select pg_temp.assert((select count(*) from public.lessons where event_id = '60000000-0000-0000-0000-0000000000e1') = 1, '넣기·지우기 거절 뒤 그대로');

-- 관리자도 시나리오·구조화 상태는 직접 못 바꾼다 (검수 함수로) ------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000006a1');
select pg_temp.assert(pg_temp.refused($q$update public.scenarios set status = 'published'$q$), '관리자도 시나리오 직접 게시 거절');
select pg_temp.assert(pg_temp.refused($q$update public.lessons set status = 'published'$q$), '관리자도 구조화 직접 게시 거절');
reset role;

-- 검수 함수: 검수자가 시나리오·구조화를 게시 ---------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000006a2');
select pg_temp.login('00000000-0000-0000-0000-0000000006a1');
select pg_temp.assert(public.review_scenario('61000000-0000-0000-0000-000000000001', 'publish', null) = 'approved_once', 'review_scenario 첫 승인(관리자)');
select pg_temp.login('00000000-0000-0000-0000-0000000006a2');
select pg_temp.assert(public.review_scenario('61000000-0000-0000-0000-000000000001', 'publish', null) = 'published', 'review_scenario로 두 번째 승인 → 게시');
select pg_temp.assert(public.review_structure('60000000-0000-0000-0000-0000000000e1', 'publish') = 4, 'review_structure로 게시');
reset role;
select pg_temp.assert((select status = 'published' and reviewed_at is not null from public.scenarios
  where id = '61000000-0000-0000-0000-000000000001'), '시나리오 게시·검수 시각');
select pg_temp.assert((select status from public.scenes where id = '62000000-0000-0000-0000-000000000001') = 'published', '장면 게시');
select pg_temp.assert((select status from public.choices where id = '63000000-0000-0000-0000-000000000001') = 'published', '선택지 게시');
select pg_temp.assert((select count(*) from public.lessons where event_id = '60000000-0000-0000-0000-0000000000e1' and status = 'published') = 1, '구조화 게시');
select pg_temp.assert((select count(*) from public.reviews where reviewer_id = '00000000-0000-0000-0000-0000000006a2' and decision = 'approve'
  and target_id in ('60000000-0000-0000-0000-0000000000e1', '61000000-0000-0000-0000-000000000001')) = 2, '검수 함수는 기록을 남긴다');

-- 사건 상태: 검수자는 못 바꾸고, 관리자는 바꾸며 기록이 남는다 --------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000006a2');
select pg_temp.assert(pg_temp.refused($q$update public.events set status = 'published' where id = '60000000-0000-0000-0000-0000000000e1'$q$), '검수자 사건 게시 거절');
select pg_temp.login('00000000-0000-0000-0000-0000000006a1');
update public.events set status = 'published' where id = '60000000-0000-0000-0000-0000000000e1';
update public.events set status = 'review' where id = '60000000-0000-0000-0000-0000000000e1';
reset role;
select pg_temp.assert((select status from public.events where id = '60000000-0000-0000-0000-0000000000e1') = 'review', '관리자는 사건 상태를 바꾼다');
select pg_temp.assert((select string_agg(decision, ',' order by decision) from public.reviews
  where target_type = 'event' and target_id = '60000000-0000-0000-0000-0000000000e1'
    and reviewer_id = '00000000-0000-0000-0000-0000000006a1') = 'approve,unpublish', '사건 게시·내림 기록');

-- DB 소유자(적재)는 그대로 바꾼다 ---------------------------------------------
update public.lessons set status = 'draft' where event_id = '60000000-0000-0000-0000-0000000000e1';
update public.scenarios set status = 'draft', reviewed_at = null where id = '61000000-0000-0000-0000-000000000001';
select pg_temp.assert((select status from public.lessons where event_id = '60000000-0000-0000-0000-0000000000e1') = 'draft', '소유자 갱신 통과');

rollback;
\o
\echo '상태 가드 테스트 통과'
