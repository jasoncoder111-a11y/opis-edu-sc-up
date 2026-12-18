-- 결과 시트 동료 통계 테스트 (T3.7, 마이그레이션 20261212000028). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 장면마다 첫 선택 1건만 기록, 동료(나 제외) 5명 미만이면 아무 행도 없음, 집계만 보이고 남의 응답 행은 안 보임.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '동료 통계 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;

insert into public.allowed_email_domains (domain) values ('peer.test');
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000009' || lpad(i::text, 2, '0'))::uuid, 'u' || i || '@peer.test'
  from generate_series(1, 7) i;

-- 게시 시나리오·장면 1개, 게시 선택지 A·B와 초안 선택지 C. 초안 시나리오의 장면 1개
insert into public.scenarios (id, event_id, job_mode, title, status)
  select '29000000-0000-0000-0000-000000000001', id, 'operator', '동료 통계 시나리오', 'published'
  from public.events where opis_event_seqn = 1029;
insert into public.scenarios (id, event_id, job_mode, title, status)
  select '29000000-0000-0000-0000-000000000002', id, 'operator', '초안 시나리오', 'draft'
  from public.events where opis_event_seqn = 1029;
insert into public.scenes (id, scenario_id, seq, narrative, status) values
  ('39000000-0000-0000-0000-000000000001', '29000000-0000-0000-0000-000000000001', 1, '장면', 'published'),
  ('39000000-0000-0000-0000-000000000002', '29000000-0000-0000-0000-000000000002', 1, '초안 장면', 'published');
insert into public.choices (id, scene_id, label, is_best, status) values
  ('49000000-0000-0000-0000-00000000000a', '39000000-0000-0000-0000-000000000001', 'A', true, 'published'),
  ('49000000-0000-0000-0000-00000000000b', '39000000-0000-0000-0000-000000000001', 'B', false, 'published'),
  ('49000000-0000-0000-0000-00000000000c', '39000000-0000-0000-0000-000000000001', 'C', false, 'draft'),
  ('49000000-0000-0000-0000-00000000000d', '39000000-0000-0000-0000-000000000002', 'D', true, 'published');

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

-- u1: A를 고르고, 다시 풀어 B를 골라도 첫 선택만 남는다 ---------------------
select pg_temp.login('00000000-0000-0000-0000-000000000901');
select public.record_scene_answer('49000000-0000-0000-0000-00000000000a');
select public.record_scene_answer('49000000-0000-0000-0000-00000000000b');
select public.record_scene_answer('49000000-0000-0000-0000-00000000000a');
select pg_temp.assert((select count(*) from public.answers) = 1, '장면마다 첫 선택 1건만 기록');
select pg_temp.assert((select choice_id from public.answers) = '49000000-0000-0000-0000-00000000000a', '첫 선택(A)이 남는다');
select pg_temp.assert((select count(*) from public.attempts) = 1, '시나리오 시도 1건');
-- 초안 선택지·초안 시나리오의 선택지·없는 선택지는 기록하지 않는다
select public.record_scene_answer('49000000-0000-0000-0000-00000000000c');
select public.record_scene_answer('49000000-0000-0000-0000-00000000000d');
select public.record_scene_answer('49000000-0000-0000-0000-0000000000ff');
select pg_temp.assert((select count(*) from public.answers) = 1, '게시되지 않은 선택지는 기록하지 않는다');

-- u2~u5: 동료 4명까지는 아무 행도 보이지 않는다 -----------------------------
select pg_temp.login('00000000-0000-0000-0000-000000000902');
select public.record_scene_answer('49000000-0000-0000-0000-00000000000a');
select pg_temp.login('00000000-0000-0000-0000-000000000903');
select public.record_scene_answer('49000000-0000-0000-0000-00000000000a');
select pg_temp.login('00000000-0000-0000-0000-000000000904');
select public.record_scene_answer('49000000-0000-0000-0000-00000000000b');
select pg_temp.login('00000000-0000-0000-0000-000000000905');
select public.record_scene_answer('49000000-0000-0000-0000-00000000000b');
-- u5가 보면 동료는 u1~u4 = 4명
select pg_temp.assert((select count(*) from public.scene_choice_stats('39000000-0000-0000-0000-000000000001')) = 0,
  '동료 4명이면 아무 행도 없다');
-- 남의 응답 행은 직접 못 읽는다 (RLS: 본인 시도의 응답만)
select pg_temp.assert((select count(*) from public.answers) = 1, '본인 응답만 보인다');
select pg_temp.assert((select count(*) from public.attempts) = 1, '본인 시도만 보인다');

-- u6: 직접 넣은 응답을 여러 번 넣어도 1표 (첫 응답만) -------------------------
select pg_temp.login('00000000-0000-0000-0000-000000000906');
insert into public.attempts (id, user_id, scenario_id)
  values ('59000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000906', '29000000-0000-0000-0000-000000000001');
insert into public.answers (attempt_id, choice_id, answered_at) values
  ('59000000-0000-0000-0000-000000000006', '49000000-0000-0000-0000-00000000000b', now() - interval '1 minute'),
  ('59000000-0000-0000-0000-000000000006', '49000000-0000-0000-0000-00000000000a', now()),
  ('59000000-0000-0000-0000-000000000006', '49000000-0000-0000-0000-00000000000a', now());
-- u6가 보면 동료 u1~u5 = 5명: A 3(u1·u2·u3), B 2(u4·u5). 본인 응답은 빠진다
select pg_temp.assert((select count(*) from public.scene_choice_stats('39000000-0000-0000-0000-000000000001')) = 2,
  '동료 5명이면 게시 선택지별 행 (초안 선택지 없음)');
select pg_temp.assert((select picks from public.scene_choice_stats('39000000-0000-0000-0000-000000000001')
  where choice_id = '49000000-0000-0000-0000-00000000000a') = 3, 'A 3명 (본인 제외)');
select pg_temp.assert((select pick_pct from public.scene_choice_stats('39000000-0000-0000-0000-000000000001')
  where choice_id = '49000000-0000-0000-0000-00000000000b') = 40, 'B 40%');

-- u7이 보면 동료 u1~u6 = 6명: u6은 첫 응답 B 1표만 → A 3, B 3
select pg_temp.login('00000000-0000-0000-0000-000000000907');
select pg_temp.assert((select sum(picks) from public.scene_choice_stats('39000000-0000-0000-0000-000000000001')) = 6,
  '직접 여러 번 넣어도 사람마다 1표');
select pg_temp.assert((select picks from public.scene_choice_stats('39000000-0000-0000-0000-000000000001')
  where choice_id = '49000000-0000-0000-0000-00000000000b') = 3, 'u6은 첫 응답(B)으로 센다');
-- 게시되지 않은 시나리오의 장면은 집계하지 않는다
select pg_temp.assert((select count(*) from public.scene_choice_stats('39000000-0000-0000-0000-000000000002')) = 0,
  '초안 시나리오 장면은 행 없음');
-- 돌려주는 열은 선택지 id·수·비율뿐 (사용자 id 없음)
select pg_temp.assert(pg_catalog.pg_get_function_result('public.scene_choice_stats(uuid)'::regprocedure)
  = 'TABLE(choice_id uuid, picks integer, pick_pct integer)', '반환 열은 선택지 id·수·비율뿐');
reset role;

rollback;
\o
\echo '동료 통계 테스트 통과'
