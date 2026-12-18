-- 콘텐츠 신고 테스트 (T3.7, 마이그레이션 20261212000027). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 로그인한 본인만 report_scene()으로 넣고(직접 쓰기 불가), 게시 장면만, 300자, 장면당 한 번, 하루 20건.
--       다른 학습자의 신고는 못 읽고 검수자·관리자는 모두 읽는다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '콘텐츠 신고 테스트 실패: %', msg; end if; end $$;
create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;
-- 문장을 실행해 오류 코드를 돌려준다 (오류가 없으면 'ok')
create function pg_temp.code_of(stmt text) returns text language plpgsql as
$$ begin execute stmt; return 'ok'; exception when others then return sqlstate; end $$;
create function pg_temp.scene(n int) returns uuid language sql immutable as
$$ select ('72000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

insert into public.allowed_email_domains (domain) values ('report.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000007a1', 'learner@report.test'),
  ('00000000-0000-0000-0000-0000000007a2', 'other@report.test'),
  ('00000000-0000-0000-0000-0000000007a3', 'reviewer@report.test'),
  ('00000000-0000-0000-0000-0000000007a4', 'admin@report.test');
update public.profiles set role = 'reviewer' where id = '00000000-0000-0000-0000-0000000007a3';
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000007a4';

-- 게시 시나리오(장면 1~25 게시, 26 초안) · 초안 시나리오(장면 30) · 미게시 사건의 게시 시나리오(장면 31)
insert into public.events (id, title, unit, event_date, status) values
  ('70000000-0000-0000-0000-000000000001', '게시 사건', '신고1호기', '2026-03-01', 'published'),
  ('70000000-0000-0000-0000-000000000002', '초안 사건', '신고2호기', '2026-03-02', 'draft');
insert into public.scenarios (id, event_id, job_mode, title, status) values
  ('71000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001', 'operator', '게시', 'published'),
  ('71000000-0000-0000-0000-000000000002', '70000000-0000-0000-0000-000000000001', 'maintenance', '초안', 'draft'),
  ('71000000-0000-0000-0000-000000000003', '70000000-0000-0000-0000-000000000002', 'operator', '미게시 사건', 'published');
insert into public.scenes (id, scenario_id, seq, narrative, status)
  select pg_temp.scene(n), '71000000-0000-0000-0000-000000000001', n, '장면', case when n = 26 then 'draft' else 'published' end
  from generate_series(1, 26) n;
insert into public.scenes (id, scenario_id, seq, narrative, status) values
  (pg_temp.scene(30), '71000000-0000-0000-0000-000000000002', 1, '장면', 'published'),
  (pg_temp.scene(31), '71000000-0000-0000-0000-000000000003', 1, '장면', 'published');

-- 비로그인: 함수 실행도 표 쓰기도 불가
set local role anon;
select pg_temp.assert(pg_temp.code_of('select public.report_scene(pg_temp.scene(1))') = '42501', '비로그인은 신고할 수 없다');
reset role;

-- 세션에 사용자가 없는 로그인 역할도 거절
set local role authenticated;
select pg_temp.login('');
select pg_temp.assert(pg_temp.code_of('select public.report_scene(pg_temp.scene(1))') = '42501', '사용자 없는 세션은 신고할 수 없다');

-- 학습자: 저장·중복·입력 검사
select pg_temp.login('00000000-0000-0000-0000-0000000007a1');
select pg_temp.assert(public.report_scene(pg_temp.scene(1), E'  시각이 달라요\n ') = 'saved', '게시 장면을 신고한다');
select pg_temp.assert(public.report_scene(pg_temp.scene(1), '또 신고') = 'duplicate', '같은 장면은 한 번만');
select pg_temp.assert((select count(*) = 1 and min(reason) = '시각이 달라요' and min(target_type) = 'scene'
  and min(user_id::text) = '00000000-0000-0000-0000-0000000007a1' from public.content_reports),
  '본인 이름으로 앞뒤 공백 없이 1행만 남고, 본인 신고는 읽는다');
select pg_temp.assert(public.report_scene(pg_temp.scene(2), '   ') = 'saved', '글 없이도 신고한다');
select pg_temp.assert((select reason is null from public.content_reports where target_id = pg_temp.scene(2)), '빈 글은 null');
select pg_temp.assert(public.report_scene(pg_temp.scene(3), repeat('가', 300)) = 'saved', '300자까지 된다');
select pg_temp.assert(pg_temp.code_of($q$select public.report_scene(pg_temp.scene(4), repeat('가', 301))$q$) = '22023', '301자는 거절');
select pg_temp.assert(pg_temp.code_of('select public.report_scene(pg_temp.scene(26))') = 'P0002', '초안 장면은 거절');
select pg_temp.assert(pg_temp.code_of('select public.report_scene(pg_temp.scene(30))') = 'P0002', '초안 시나리오의 장면은 거절');
select pg_temp.assert(pg_temp.code_of('select public.report_scene(pg_temp.scene(31))') = 'P0002', '미게시 사건의 장면은 거절');
select pg_temp.assert(pg_temp.code_of('select public.report_scene(null)') = 'P0002', '장면 없이는 거절');

-- 표 직접 쓰기 불가 (본인 이름이어도)
select pg_temp.assert(pg_temp.code_of($q$insert into public.content_reports (user_id, target_type, target_id)
  values ('00000000-0000-0000-0000-0000000007a1', 'scene', pg_temp.scene(5))$q$) = '42501', '직접 넣을 수 없다');
select pg_temp.assert(pg_temp.code_of($q$update public.content_reports set reason = 'x'$q$) = '42501', '고칠 수 없다');
select pg_temp.assert(pg_temp.code_of('delete from public.content_reports') = '42501', '지울 수 없다');

-- 하루 20건: 이미 3건 → 17건 더 되고 그다음은 한도. 한도여도 이미 신고한 장면은 duplicate
select pg_temp.assert((select bool_and(public.report_scene(pg_temp.scene(n)) = 'saved') from generate_series(4, 20) n), '20건까지 저장');
select pg_temp.assert(public.report_scene(pg_temp.scene(21)) = 'limit', '21번째는 한도');
select pg_temp.assert(public.report_scene(pg_temp.scene(1)) = 'duplicate', '한도여도 중복은 중복으로 알린다');
reset role;
select pg_temp.assert((select count(*) from public.content_reports where user_id = '00000000-0000-0000-0000-0000000007a1') = 20, '20행만 남는다');
-- 어제 신고는 오늘 한도에 세지 않는다
update public.content_reports set created_at = now() - interval '1 day' where user_id = '00000000-0000-0000-0000-0000000007a1';
set local role authenticated;
select pg_temp.assert(public.report_scene(pg_temp.scene(21)) = 'saved', '다음 날에는 다시 신고한다');

-- 다른 학습자: 남의 신고는 안 보이고, 같은 장면을 따로 신고한다
select pg_temp.login('00000000-0000-0000-0000-0000000007a2');
select pg_temp.assert((select count(*) from public.content_reports) = 0, '다른 사람의 신고는 못 읽는다');
select pg_temp.assert(public.report_scene(pg_temp.scene(1)) = 'saved', '다른 사람은 같은 장면을 신고한다');
select pg_temp.assert((select count(*) from public.content_reports) = 1, '자기 신고만 읽는다');

-- 스태프는 모두 읽는다
select pg_temp.login('00000000-0000-0000-0000-0000000007a3');
select pg_temp.assert((select count(*) from public.content_reports) = 22, '검수자는 모두 읽는다');
select pg_temp.login('00000000-0000-0000-0000-0000000007a4');
select pg_temp.assert((select count(*) from public.content_reports) = 22, '관리자는 모두 읽는다');
reset role;

rollback;
\o
\echo '콘텐츠 신고 테스트 통과'
