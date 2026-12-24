-- 결과 시트 동료 통계 테스트 (T3.7, 마이그레이션 20261212000028). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 장면마다 첫 선택 1건만 기록(함수로만, 직접 쓰기 불가), 내가 답한 장면에서 내 선택의 동료 비율 1행만,
--       동료(나 제외) 5명 미만이면 행 없음, 비율은 10% 단위, 게시되지 않은 사건·시나리오·선택지는 제외.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '동료 통계 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(n int) returns void language sql as
$$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000009' || lpad(n::text, 2, '0'), true) $$;

-- 장면의 내 비율 (행이 없으면 null)
create function pg_temp.share(scene text) returns int language sql as
$$ select share_pct from public.scene_choice_stats(scene::uuid) $$;
create function pg_temp.row_count(scene text) returns bigint language sql as
$$ select count(*) from public.scene_choice_stats(scene::uuid) $$;

insert into public.allowed_email_domains (domain) values ('peer.test');
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000009' || lpad(i::text, 2, '0'))::uuid, 'u' || i || '@peer.test'
  from generate_series(1, 9) i;

-- 게시 사건(시드 1029)의 게시 시나리오: 장면1(A·B 게시, C 초안), 장면2(E·F)
-- 초안 시나리오 장면(D), 초안 사건의 게시 시나리오 장면(G)
insert into public.events (id, title, unit, event_date, status)
  values ('19000000-0000-0000-0000-000000000001', '초안 사건', '테스트호기', '2026-01-01', 'draft');
insert into public.scenarios (id, event_id, job_mode, title, status)
  select '29000000-0000-0000-0000-000000000001', id, 'operator', '동료 통계 시나리오', 'published'
  from public.events where opis_event_seqn = 1029;
insert into public.scenarios (id, event_id, job_mode, title, status)
  select '29000000-0000-0000-0000-000000000002', id, 'operator', '초안 시나리오', 'draft'
  from public.events where opis_event_seqn = 1029;
insert into public.scenarios (id, event_id, job_mode, title, status) values
  ('29000000-0000-0000-0000-000000000003', '19000000-0000-0000-0000-000000000001', 'operator', '초안 사건 시나리오', 'published');
insert into public.scenes (id, scenario_id, seq, narrative, status) values
  ('39000000-0000-0000-0000-000000000001', '29000000-0000-0000-0000-000000000001', 1, '장면1', 'published'),
  ('39000000-0000-0000-0000-000000000003', '29000000-0000-0000-0000-000000000001', 2, '장면2', 'published'),
  ('39000000-0000-0000-0000-000000000002', '29000000-0000-0000-0000-000000000002', 1, '초안 시나리오 장면', 'published'),
  ('39000000-0000-0000-0000-000000000004', '29000000-0000-0000-0000-000000000003', 1, '초안 사건 장면', 'published');
insert into public.choices (id, scene_id, label, is_best, status) values
  ('49000000-0000-0000-0000-00000000000a', '39000000-0000-0000-0000-000000000001', 'A', true, 'published'),
  ('49000000-0000-0000-0000-00000000000b', '39000000-0000-0000-0000-000000000001', 'B', false, 'published'),
  ('49000000-0000-0000-0000-00000000000c', '39000000-0000-0000-0000-000000000001', 'C', false, 'draft'),
  ('49000000-0000-0000-0000-00000000000d', '39000000-0000-0000-0000-000000000002', 'D', true, 'published'),
  ('49000000-0000-0000-0000-00000000000e', '39000000-0000-0000-0000-000000000003', 'E', true, 'published'),
  ('49000000-0000-0000-0000-00000000000f', '39000000-0000-0000-0000-000000000003', 'F', false, 'published'),
  ('49000000-0000-0000-0000-000000000010', '39000000-0000-0000-0000-000000000004', 'G', true, 'published');

-- 비로그인: 두 함수 모두 못 부른다 -----------------------------------------
set local role anon;
do $$ begin
  perform public.record_scene_answer('49000000-0000-0000-0000-00000000000a');
  raise exception '동료 통계 테스트 실패: anon이 선택을 기록하면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.scene_choice_stats('39000000-0000-0000-0000-000000000001');
  raise exception '동료 통계 테스트 실패: anon이 동료 통계를 읽으면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

set local role authenticated;

-- 시도·응답은 직접 못 쓴다 (함수로만) ---------------------------------------
select pg_temp.login(1);
do $$ begin
  insert into public.attempts (user_id, scenario_id)
    values ('00000000-0000-0000-0000-000000000901', '29000000-0000-0000-0000-000000000001');
  raise exception '동료 통계 테스트 실패: 시도를 직접 쓰면 안 된다';
exception when insufficient_privilege then null; end $$;

-- u1: A를 고르고, 다시 풀어 B를 골라도 첫 선택만 남는다 ---------------------
select public.record_scene_answer('49000000-0000-0000-0000-00000000000a');
select public.record_scene_answer('49000000-0000-0000-0000-00000000000b');
select public.record_scene_answer('49000000-0000-0000-0000-00000000000a');
select pg_temp.assert((select count(*) from public.answers) = 1, '장면마다 첫 선택 1건만 기록');
select pg_temp.assert((select choice_id from public.answers) = '49000000-0000-0000-0000-00000000000a', '첫 선택(A)이 남는다');
select pg_temp.assert((select count(*) from public.attempts) = 1, '시나리오 시도 1건');
do $$ begin
  insert into public.answers (attempt_id, choice_id)
    select id, '49000000-0000-0000-0000-00000000000b' from public.attempts;
  raise exception '동료 통계 테스트 실패: 응답을 직접 쓰면 안 된다';
exception when insufficient_privilege then null; end $$;
-- 초안 선택지·초안 시나리오·초안 사건의 선택지·없는 선택지는 기록하지 않는다
select public.record_scene_answer('49000000-0000-0000-0000-00000000000c');
select public.record_scene_answer('49000000-0000-0000-0000-00000000000d');
select public.record_scene_answer('49000000-0000-0000-0000-000000000010');
select public.record_scene_answer('49000000-0000-0000-0000-0000000000ff');
select pg_temp.assert((select count(*) from public.answers) = 1, '게시되지 않은 사건·시나리오·선택지는 기록하지 않는다');

-- u2~u5 (u2·u3 A, u4·u5 B): u5가 보면 동료 u1~u4 = 4명 → 행 없음 ---------
select pg_temp.login(2); select public.record_scene_answer('49000000-0000-0000-0000-00000000000a');
select pg_temp.login(3); select public.record_scene_answer('49000000-0000-0000-0000-00000000000a');
select pg_temp.login(4); select public.record_scene_answer('49000000-0000-0000-0000-00000000000b');
select pg_temp.login(5); select public.record_scene_answer('49000000-0000-0000-0000-00000000000b');
select pg_temp.assert(pg_temp.row_count('39000000-0000-0000-0000-000000000001') = 0, '동료 4명이면 행 없음');
select pg_temp.assert((select count(*) from public.answers) = 1, '남의 응답 행은 안 보인다');
select pg_temp.assert((select count(*) from public.attempts) = 1, '남의 시도는 안 보인다');

-- u6: 동료가 5명이어도 아직 안 답한 장면은 행 없음 ---------------------------
select pg_temp.login(6);
select pg_temp.assert(pg_temp.row_count('39000000-0000-0000-0000-000000000001') = 0, '답하기 전에는 행 없음');
-- u6 기록이 여러 건이어도(적재 등 서버 쓰기) 첫 응답(B)만 센다
reset role;
insert into public.attempts (id, user_id, scenario_id)
  values ('59000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000906', '29000000-0000-0000-0000-000000000001');
insert into public.answers (attempt_id, choice_id, answered_at) values
  ('59000000-0000-0000-0000-000000000006', '49000000-0000-0000-0000-00000000000b', now() - interval '1 minute'),
  ('59000000-0000-0000-0000-000000000006', '49000000-0000-0000-0000-00000000000a', now()),
  ('59000000-0000-0000-0000-000000000006', '49000000-0000-0000-0000-00000000000a', now());
set local role authenticated;
select pg_temp.login(6);
-- 동료 u1~u5: B 2/5 = 40%. 내 선택 1행만 (다른 선택지·수·총원 없음)
select pg_temp.assert(pg_temp.row_count('39000000-0000-0000-0000-000000000001') = 1, '내 선택 1행만');
select pg_temp.assert((select choice_id from public.scene_choice_stats('39000000-0000-0000-0000-000000000001'))
  = '49000000-0000-0000-0000-00000000000b', '첫 선택(B) 기준');
select pg_temp.assert(pg_temp.share('39000000-0000-0000-0000-000000000001') = 40, 'B 40%');
-- u1: 동료 u2~u6 중 A는 u2·u3 → 2/5 = 40%
select pg_temp.login(1);
select pg_temp.assert(pg_temp.share('39000000-0000-0000-0000-000000000001') = 40, 'A 40% (본인 제외, u6은 1표)');
-- u7: A → 동료 u1~u6 중 A 3명 = 50%
select pg_temp.login(7); select public.record_scene_answer('49000000-0000-0000-0000-00000000000a');
select pg_temp.assert(pg_temp.share('39000000-0000-0000-0000-000000000001') = 50, 'A 50%');

-- 장면2: u1~u7 모두 E, u8 F, u9 F ---------------------------------------
select pg_temp.login(1); select public.record_scene_answer('49000000-0000-0000-0000-00000000000e');
select pg_temp.login(2); select public.record_scene_answer('49000000-0000-0000-0000-00000000000e');
select pg_temp.login(3); select public.record_scene_answer('49000000-0000-0000-0000-00000000000e');
select pg_temp.login(4); select public.record_scene_answer('49000000-0000-0000-0000-00000000000e');
select pg_temp.login(5); select public.record_scene_answer('49000000-0000-0000-0000-00000000000e');
select pg_temp.login(6); select public.record_scene_answer('49000000-0000-0000-0000-00000000000e');
select pg_temp.login(7); select public.record_scene_answer('49000000-0000-0000-0000-00000000000e');
select pg_temp.assert(pg_temp.share('39000000-0000-0000-0000-000000000003') = 100, '동료 모두 같은 선택이면 100');
select pg_temp.login(8); select public.record_scene_answer('49000000-0000-0000-0000-00000000000f');
select pg_temp.assert(pg_temp.share('39000000-0000-0000-0000-000000000003') = 0, '같은 선택 동료가 없으면 0');
select pg_temp.login(9); select public.record_scene_answer('49000000-0000-0000-0000-00000000000f');
-- 동료 u1~u8 중 F 1명 = 12.5% → 10
select pg_temp.assert(pg_temp.share('39000000-0000-0000-0000-000000000003') = 10, '10% 단위로 반올림');
-- u1: 동료 u2~u9 중 E 6명 = 75% → 80
select pg_temp.login(1);
select pg_temp.assert(pg_temp.share('39000000-0000-0000-0000-000000000003') = 80, '75%는 80');

-- 게시되지 않은 시나리오·사건의 장면은 행 없음 (서버가 응답을 넣어 두어도)
reset role;
insert into public.attempts (user_id, scenario_id)
  select ('00000000-0000-0000-0000-0000000009' || lpad(i::text, 2, '0'))::uuid, '29000000-0000-0000-0000-000000000003'
  from generate_series(1, 7) i;
insert into public.answers (attempt_id, choice_id)
  select id, '49000000-0000-0000-0000-000000000010' from public.attempts where scenario_id = '29000000-0000-0000-0000-000000000003';
set local role authenticated;
select pg_temp.login(1);
select pg_temp.assert(pg_temp.row_count('39000000-0000-0000-0000-000000000004') = 0, '초안 사건 장면은 행 없음');
select pg_temp.assert(pg_temp.row_count('39000000-0000-0000-0000-000000000002') = 0, '초안 시나리오 장면은 행 없음');

-- 돌려주는 열은 내 선택지 id·비율뿐 (사용자 id·수·총원 없음)
select pg_temp.assert(pg_catalog.pg_get_function_result('public.scene_choice_stats(uuid)'::regprocedure)
  = 'TABLE(choice_id uuid, share_pct integer)', '반환 열은 선택지 id·비율뿐');
reset role;

rollback;
\o
\echo '동료 통계 테스트 통과'
