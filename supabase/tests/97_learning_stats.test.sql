-- 학습 통계·학습자 신호 테스트 (T6.7, 마이그레이션 20261212000032). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: admin_learning_stats는 관리자만, 게시 장면만, 사용자 id 없이 집계만. 응답 5명 미만이면 비율 null.
--       완료율 = 게시 장면 모두에 첫 응답이 있는 사람 / 한 장면이라도 답한 사람.
--       신호(정답률 10% 미만·95% 초과, 신고 3건 이상)와 flag_review_signals(기본은 목록만, apply일 때만 장면 qa_status 변경).
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '학습 통계 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(n int) returns void language sql as
$$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000097' || lpad(n::text, 2, '0'), true) $$;

insert into public.allowed_email_domains (domain) values ('stats.test');
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000097' || lpad(i::text, 2, '0'))::uuid, 'u' || i || '@stats.test'
  from generate_series(1, 8) i;
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-000000009701';
update public.profiles set role = 'reviewer' where id = '00000000-0000-0000-0000-000000009708';

-- 게시 사건(시드 1029)의 게시 시나리오 X: 장면1(A 최선·B), 장면2(C 최선·D). 초안 시나리오 장면(E)
insert into public.scenarios (id, event_id, job_mode, title, status)
  select '29700000-0000-0000-0000-000000000001', id, 'operator', '통계 시나리오', 'published'
  from public.events where opis_event_seqn = 1029;
insert into public.scenarios (id, event_id, job_mode, title, status)
  select '29700000-0000-0000-0000-000000000002', id, 'operator', '초안 시나리오', 'draft'
  from public.events where opis_event_seqn = 1029;
insert into public.scenes (id, scenario_id, seq, narrative, status, qa_status) values
  ('39700000-0000-0000-0000-000000000001', '29700000-0000-0000-0000-000000000001', 1, '장면1', 'published', 'passed'),
  ('39700000-0000-0000-0000-000000000002', '29700000-0000-0000-0000-000000000001', 2, '장면2', 'published', 'passed'),
  ('39700000-0000-0000-0000-000000000003', '29700000-0000-0000-0000-000000000002', 1, '초안 시나리오 장면', 'published', 'passed');
insert into public.choices (id, scene_id, label, is_best, status) values
  ('49700000-0000-0000-0000-00000000000a', '39700000-0000-0000-0000-000000000001', 'A', true, 'published'),
  ('49700000-0000-0000-0000-00000000000b', '39700000-0000-0000-0000-000000000001', 'B', false, 'published'),
  ('49700000-0000-0000-0000-00000000000c', '39700000-0000-0000-0000-000000000002', 'C', true, 'published'),
  ('49700000-0000-0000-0000-00000000000d', '39700000-0000-0000-0000-000000000002', 'D', false, 'published'),
  ('49700000-0000-0000-0000-00000000000e', '39700000-0000-0000-0000-000000000003', 'E', true, 'published');

-- 학습 기록: u1~u6 장면1 B(첫 선택), u1은 다시 풀어 A를 골라도 첫 선택만. u1~u4 장면2 C. u1~u3 장면2 신고
set local role authenticated;
do $$ begin
  for i in 1..6 loop
    perform pg_temp.login(i);
    perform public.record_scene_answer('49700000-0000-0000-0000-00000000000b');
  end loop;
  perform pg_temp.login(1);
  perform public.record_scene_answer('49700000-0000-0000-0000-00000000000a');
  for i in 1..4 loop
    perform pg_temp.login(i);
    perform public.record_scene_answer('49700000-0000-0000-0000-00000000000c');
  end loop;
  for i in 1..3 loop
    perform pg_temp.login(i);
    perform public.report_scene('39700000-0000-0000-0000-000000000002', '이상해요');
  end loop;
end $$;

-- 비로그인·학습자·검수자는 통계를 못 본다 ------------------------------------
reset role;
set local role anon;
do $$ begin
  perform public.admin_learning_stats();
  raise exception '학습 통계 테스트 실패: anon이 통계를 보면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;
set local role authenticated;
select pg_temp.login(2);
do $$ begin
  perform public.admin_learning_stats();
  raise exception '학습 통계 테스트 실패: 학습자가 통계를 보면 안 된다';
exception when insufficient_privilege then null; end $$;
select pg_temp.login(8);
do $$ begin
  perform public.admin_learning_stats();
  raise exception '학습 통계 테스트 실패: 검수자가 통계를 보면 안 된다';
exception when insufficient_privilege then null; end $$;
-- 관리자라도 재검토 등록·내부 집계는 직접 못 부른다 (DB 소유자 연결만)
select pg_temp.login(1);
do $$ begin
  perform public.flag_review_signals(true);
  raise exception '학습 통계 테스트 실패: 로그인 사용자가 재검토 등록을 부르면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.learning_scene_base();
  raise exception '학습 통계 테스트 실패: 내부 집계를 직접 부르면 안 된다';
exception when insufficient_privilege then null; end $$;

-- 관리자: 게시 장면만, 집계만 ---------------------------------------------------
create temp table s1 on commit drop as
  select * from public.admin_learning_stats() where scene_id = '39700000-0000-0000-0000-000000000001';
create temp table s2 on commit drop as
  select * from public.admin_learning_stats() where scene_id = '39700000-0000-0000-0000-000000000002';
select pg_temp.assert((select count(*) from public.admin_learning_stats()
  where scenario_id = '29700000-0000-0000-0000-000000000001') = 2, '게시 시나리오의 장면 2행');
select pg_temp.assert(not exists (select 1 from public.admin_learning_stats()
  where scenario_id = '29700000-0000-0000-0000-000000000002'), '초안 시나리오는 없다');
select pg_temp.assert((select learners from s1) = 6, '장면1 응답 6명 (사람마다 첫 선택 1건)');
select pg_temp.assert((select best_pct from s1) = 0, '장면1 최선 선택 0% (다시 풀기는 세지 않음)');
select pg_temp.assert((select signals from s1) = array['low_best'], '장면1 신호: 정답률 10% 미만');
select pg_temp.assert((select learners from s2) = 4, '장면2 응답 4명');
select pg_temp.assert((select best_pct from s2) is null, '응답 5명 미만이면 비율 없음');
select pg_temp.assert((select reports from s2) = 3, '장면2 신고 3건');
select pg_temp.assert((select signals from s2) = array['reports'], '장면2 신호: 신고 3건 이상 (비율 신호는 5명 미만이라 없음)');
select pg_temp.assert((select started from s1) = 6 and (select completed from s1) = 4, '시작 6명 · 완료 4명');
select pg_temp.assert((select completion_pct from s1) = 67, '완료율 67%');
select pg_temp.assert(not (select flagged from s1), '아직 재검토 등록 전');
select pg_temp.assert(pg_catalog.pg_get_function_result('public.admin_learning_stats()'::regprocedure) not like '%user%',
  '사용자 열은 돌려주지 않는다');
reset role;

-- 신호 규칙 경계 -----------------------------------------------------------------
select pg_temp.assert(public.learning_signals(20, 1, 0) = array['low_best'], '5%는 낮음');
select pg_temp.assert(public.learning_signals(20, 2, 0) = '{}'::text[], '10%는 신호 아님');
select pg_temp.assert(public.learning_signals(20, 19, 0) = '{}'::text[], '95%는 신호 아님');
select pg_temp.assert(public.learning_signals(20, 20, 0) = array['high_best'], '100%는 높음');
select pg_temp.assert(public.learning_signals(4, 4, 2) = '{}'::text[], '응답 4명·신고 2건은 신호 아님');
select pg_temp.assert(public.learning_signals(5, 5, 3) = array['high_best', 'reports'], '신호 여러 개');

-- 재검토 등록: 기본은 목록만 ------------------------------------------------------
select pg_temp.assert((select count(*) from public.flag_review_signals()
  where scene_id in ('39700000-0000-0000-0000-000000000001', '39700000-0000-0000-0000-000000000002')
    and newly_flagged) = 2, '목록만: 새로 등록될 장면 2개');
select pg_temp.assert((select count(*) from public.scenes
  where scenario_id = '29700000-0000-0000-0000-000000000001' and qa_status = 'needs_attention') = 0, '목록만이면 바꾸지 않는다');
-- apply: 장면 qa_status만 needs_attention, 시나리오·게시 상태는 그대로
select pg_temp.assert((select count(*) from public.flag_review_signals(true)
  where scene_id in ('39700000-0000-0000-0000-000000000001', '39700000-0000-0000-0000-000000000002')
    and newly_flagged) = 2, '등록: 2개');
select pg_temp.assert((select count(*) from public.scenes
  where scenario_id = '29700000-0000-0000-0000-000000000001' and qa_status = 'needs_attention' and status = 'published') = 2,
  '장면 2개가 재검토 대기, 게시는 그대로');
select pg_temp.assert((select qa_status from public.scenarios where id = '29700000-0000-0000-0000-000000000001') = 'pending',
  '시나리오 qa_status는 바꾸지 않는다');
-- 다시 돌려도 새 등록 없음 (멱등)
select pg_temp.assert((select count(*) from public.flag_review_signals(true)
  where scene_id in ('39700000-0000-0000-0000-000000000001', '39700000-0000-0000-0000-000000000002')
    and newly_flagged) = 0, '두 번째 실행은 새 등록 없음');

set local role authenticated;
select pg_temp.login(1);
select pg_temp.assert((select flagged from public.admin_learning_stats()
  where scene_id = '39700000-0000-0000-0000-000000000001'), '통계 화면에 재검토 대기 표시');
reset role;

rollback;
\o
\echo '학습 통계 테스트 통과'
