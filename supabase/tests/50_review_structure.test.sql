-- 구조화 게시·내리기 테스트 (T6.3, 마이그레이션 20261212000019). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 스태프(검수자·관리자)만 review_structure로 네 표를 한 번에 게시·내리고 reviews 1행을 남긴다.
--       학습자·비로그인은 못 하고, 중간에 실패하면 아무것도 바뀌지 않으며, 다른 사건은 건드리지 않는다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '구조화 게시 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;

-- 사건 e1의 네 표 상태를 "표:상태" 묶음으로 (순서 고정)
create function pg_temp.states(e uuid) returns text language sql as $$
  select string_agg(x, ',' order by x) from (
    select 'timeline:' || status as x from public.timeline_items where event_id = e
    union all select 'causes:' || status from public.causes where event_id = e
    union all select 'actions:' || status from public.actions where event_id = e
    union all select 'lessons:' || status from public.lessons where event_id = e) s $$;

create function pg_temp.reviews(e uuid) returns text language sql as $$
  select coalesce(string_agg(decision, ',' order by created_at, decision), '')
  from public.reviews where target_type = 'event_structure' and target_id = e $$;

insert into public.allowed_email_domains (domain) values ('structure.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000005a1', 'boss@structure.test'),
  ('00000000-0000-0000-0000-0000000005a2', 'rev@structure.test'),
  ('00000000-0000-0000-0000-0000000005a3', 'learner@structure.test');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000005a1';
update public.profiles set role = 'reviewer' where id = '00000000-0000-0000-0000-0000000005a2';

insert into public.events (id, source_folder, event_date, unit, title, status) values
  ('50000000-0000-0000-0000-0000000000e1', 'structure-test-e1', '2025-01-01', '시험1호기', '구조화 사건 1', 'published'),
  ('50000000-0000-0000-0000-0000000000e2', 'structure-test-e2', '2025-01-02', '시험2호기', '구조화 사건 2', 'published');
insert into public.timeline_items (event_id, seq, description, status) values
  ('50000000-0000-0000-0000-0000000000e1', 1, '첫 장면', 'draft'),
  ('50000000-0000-0000-0000-0000000000e1', 2, '둘째 장면', 'review'),
  ('50000000-0000-0000-0000-0000000000e2', 1, '다른 사건', 'review');
insert into public.causes (event_id, level, description, analyst, status) values
  ('50000000-0000-0000-0000-0000000000e1', 'direct', '직접 원인', 'kins', 'draft');
insert into public.actions (event_id, term, description, status) values
  ('50000000-0000-0000-0000-0000000000e1', 'short', '단기 조치', 'review');
insert into public.lessons (event_id, text, status) values
  ('50000000-0000-0000-0000-0000000000e1', '교훈', 'published');

-- 학습자: 함수 안에서 거절, 아무것도 안 바뀐다 ---------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000005a3');
do $$ begin
  perform public.review_structure('50000000-0000-0000-0000-0000000000e1', 'publish');
  raise exception '구조화 게시 테스트 실패: 학습자가 게시하면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- 비로그인: 실행 권한이 없다 ---------------------------------------------
set local role anon;
select pg_temp.login('');
do $$ begin
  perform public.review_structure('50000000-0000-0000-0000-0000000000e1', 'publish');
  raise exception '구조화 게시 테스트 실패: 비로그인이 게시하면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;
select pg_temp.assert(pg_temp.states('50000000-0000-0000-0000-0000000000e1')
  = 'actions:review,causes:draft,lessons:published,timeline:draft,timeline:review', '거절 뒤 상태 그대로');
select pg_temp.assert(pg_temp.reviews('50000000-0000-0000-0000-0000000000e1') = '', '거절 뒤 기록 없음');

-- 중간 실패: 마지막 표(lessons)에서 오류가 나면 앞 표도 바뀌지 않고 기록도 없다 --
create function public.test_fail_lessons() returns trigger language plpgsql as
$$ begin raise exception 'forced failure' using errcode = 'ZZ001'; end $$;
create trigger test_fail_lessons before update on public.lessons for each row execute function public.test_fail_lessons();
-- lessons에 게시 전 행이 있어야 트리거가 탄다
insert into public.lessons (event_id, text, status) values ('50000000-0000-0000-0000-0000000000e1', '새 교훈', 'draft');
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000005a2');
do $$ begin
  perform public.review_structure('50000000-0000-0000-0000-0000000000e1', 'publish');
  raise exception '구조화 게시 테스트 실패: 강제 오류가 나야 한다';
exception when sqlstate 'ZZ001' then null; end $$;
reset role;
select pg_temp.assert(pg_temp.states('50000000-0000-0000-0000-0000000000e1')
  = 'actions:review,causes:draft,lessons:draft,lessons:published,timeline:draft,timeline:review', '중간 실패 뒤 네 표 모두 그대로');
select pg_temp.assert(pg_temp.reviews('50000000-0000-0000-0000-0000000000e1') = '', '중간 실패 뒤 기록 없음');
drop trigger test_fail_lessons on public.lessons;
drop function public.test_fail_lessons();
delete from public.lessons where event_id = '50000000-0000-0000-0000-0000000000e1' and status = 'draft';

-- 검수자: 게시 전 행 전부를 한 번에 게시, 기록 1행 --------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000005a2');
select pg_temp.assert(public.review_structure('50000000-0000-0000-0000-0000000000e1', 'publish') = 4, '게시 전 4행을 게시');
reset role;
select pg_temp.assert(pg_temp.states('50000000-0000-0000-0000-0000000000e1')
  = 'actions:published,causes:published,lessons:published,timeline:published,timeline:published', '네 표 모두 게시');
select pg_temp.assert(pg_temp.reviews('50000000-0000-0000-0000-0000000000e1') = 'approve', '게시 기록 1행');
select pg_temp.assert((select reviewer_id from public.reviews where target_type = 'event_structure'
  and target_id = '50000000-0000-0000-0000-0000000000e1') = '00000000-0000-0000-0000-0000000005a2', '기록에 검수자');
select pg_temp.assert(pg_temp.states('50000000-0000-0000-0000-0000000000e2') = 'timeline:review', '다른 사건은 그대로');

-- 다시 게시: 바뀐 행이 없으면 0, 기록도 남기지 않는다
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000005a2');
select pg_temp.assert(public.review_structure('50000000-0000-0000-0000-0000000000e1', 'publish') = 0, '다시 게시하면 0');
-- 잘못된 입력
do $$ begin
  perform public.review_structure('50000000-0000-0000-0000-0000000000e1', 'delete');
  raise exception '구조화 게시 테스트 실패: 없는 동작이면 안 된다';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.review_structure(null, 'publish');
  raise exception '구조화 게시 테스트 실패: 사건 없이 하면 안 된다';
exception when invalid_parameter_value then null; end $$;
reset role;
select pg_temp.assert(pg_temp.reviews('50000000-0000-0000-0000-0000000000e1') = 'approve', '변화 없는 게시·잘못된 입력은 기록 없음');

-- 관리자: 내리기 = 게시 행 전부를 검수 대기로, 기록 1행 ---------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000005a1');
select pg_temp.assert(public.review_structure('50000000-0000-0000-0000-0000000000e1', 'unpublish') = 5, '게시 5행을 내림');
reset role;
select pg_temp.assert(pg_temp.states('50000000-0000-0000-0000-0000000000e1')
  = 'actions:review,causes:review,lessons:review,timeline:review,timeline:review', '네 표 모두 검수 대기로');
select pg_temp.assert((select count(*) from public.reviews where target_type = 'event_structure'
  and target_id = '50000000-0000-0000-0000-0000000000e1' and decision = 'unpublish'
  and reviewer_id = '00000000-0000-0000-0000-0000000005a1') = 1, '내리기 기록 1행');
select pg_temp.assert(pg_temp.states('50000000-0000-0000-0000-0000000000e2') = 'timeline:review', '다른 사건은 여전히 그대로');

rollback;
\o
\echo '구조화 게시 테스트 통과'
