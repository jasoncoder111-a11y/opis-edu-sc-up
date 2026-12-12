-- 팀 목표·팀 리그 테스트 (T5.6, 마이그레이션 20261212000013). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 주간 합계는 스냅샷 증가분만 세고, 학습자는 자기 팀 합계와 이름 공개한 팀원만 본다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '팀 리그 테스트 실패: %', msg; end if; end $$;

-- 로그인 사용자로 바꾼다
create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;

-- 오늘(서울) 날짜로 그날 3분 도전을 모두 마친 스냅샷 조각
create function pg_temp.daily_done(d date) returns jsonb language sql as $$
  select jsonb_build_object('day', jsonb_build_object(
    'date', to_char(d, 'YYYY-MM-DD'),
    'cardIds', jsonb_build_array('c1', 'c2'),
    'answers', jsonb_build_object('c1', true, 'c2', false)))
$$;

insert into public.allowed_email_domains (domain) values ('league.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000001a1', 'a1@league.test'),   -- A팀, 이름 공개
  ('00000000-0000-0000-0000-0000000001a2', 'a2@league.test'),   -- A팀, 비공개(기본)
  ('00000000-0000-0000-0000-0000000001a3', 'a3@league.test'),   -- A팀, 공개했지만 이번 주 XP 없음
  ('00000000-0000-0000-0000-0000000001b1', 'b1@league.test'),   -- B팀, 이름 공개
  ('00000000-0000-0000-0000-0000000001c1', 'nobody@league.test'), -- 소속 없음
  ('00000000-0000-0000-0000-0000000001d1', 'boss@league.test');   -- 관리자, 소속 없음
insert into public.teams (id, name, weekly_goal) values
  ('50000000-0000-0000-0000-00000000000a', '발전운영A', null),
  ('50000000-0000-0000-0000-00000000000b', '정비B', 4);
update public.profiles set team_id = '50000000-0000-0000-0000-00000000000a'
  where id in ('00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000001a2', '00000000-0000-0000-0000-0000000001a3');
update public.profiles set team_id = '50000000-0000-0000-0000-00000000000b' where id = '00000000-0000-0000-0000-0000000001b1';
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000001d1';

select pg_temp.assert((select bool_and(not league_opt_in) from public.profiles), '이름 공개는 기본 꺼짐');

-- 학습자: 소속은 못 바꾸고 이름 공개는 본인만 바꾼다 ----------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000001a1');
do $$ begin
  update public.profiles set team_id = '50000000-0000-0000-0000-00000000000b' where id = auth.uid();
  raise exception '팀 리그 테스트 실패: 학습자가 소속을 바꾸면 안 된다';
exception when insufficient_privilege then null; end $$;
update public.profiles set league_opt_in = true, display_name = '김안전' where id = auth.uid();
select pg_temp.assert((select league_opt_in from public.profiles where id = auth.uid()), '본인 이름 공개를 켠다');
-- 남의 공개 설정은 못 바꾼다 (RLS: 0행)
update public.profiles set league_opt_in = true where id = '00000000-0000-0000-0000-0000000001a2';
do $$ begin
  perform public.set_member_team('00000000-0000-0000-0000-0000000001a2', '50000000-0000-0000-0000-00000000000b');
  raise exception '팀 리그 테스트 실패: 학습자가 소속을 지정하면 안 된다';
exception when insufficient_privilege then null; end $$;
-- 주간 합계 표는 직접 쓸 수 없다
do $$ begin
  insert into public.weekly_activity (user_id, week_start, xp)
    values (auth.uid(), date_trunc('week', now())::date, 9999);
  raise exception '팀 리그 테스트 실패: 학습자가 주간 합계를 직접 쓰면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.record_weekly_activity();
  raise exception '팀 리그 테스트 실패: 트리거 함수를 직접 부르면 안 된다';
exception when insufficient_privilege then null; end $$;

-- a1: 첫 저장(시나리오 1 완료 70XP) → 3분 도전 완주(+50XP) ---------------
insert into public.learner_progress (user_id, data)
  values (auth.uid(), '{"xp": 70, "completedScenarios": ["s1"]}');
update public.learner_progress
  set data = jsonb_build_object('xp', 120, 'completedScenarios', jsonb_build_array('s1'),
                                'challenge', pg_temp.daily_done((now() at time zone 'Asia/Seoul')::date))
  where user_id = auth.uid();
-- 같은 스냅샷 다시 저장: 변화 없음
update public.learner_progress set data = data, updated_at = now() where user_id = auth.uid();
select pg_temp.assert((select xp from public.weekly_activity) = 120, 'XP 증가분 합계 120');
select pg_temp.assert((select cardinality(scenario_ids) from public.weekly_activity) = 1, '시나리오 1건');
select pg_temp.assert((select daily_days from public.weekly_activity) = 1, '3분 도전 완주 1일');
-- 낡은 기기 기록이 덮었다(XP 70, 도전 미완) 다시 돌아와도 두 번 세지 않는다
update public.learner_progress set data = '{"xp": 70, "completedScenarios": []}' where user_id = auth.uid();
update public.learner_progress
  set data = jsonb_build_object('xp', 130, 'completedScenarios', jsonb_build_array('s1'),
                                'challenge', pg_temp.daily_done((now() at time zone 'Asia/Seoul')::date))
  where user_id = auth.uid();
select pg_temp.assert((select xp from public.weekly_activity) = 130, '최고값 위로 오른 10만 더한다');
select pg_temp.assert((select cardinality(scenario_ids) from public.weekly_activity) = 1, '같은 주 같은 시나리오는 한 번');
select pg_temp.assert((select daily_days from public.weekly_activity) = 1, '같은 날 도전은 한 번');
-- 깨진 스냅샷도 저장은 된다 (집계만 건너뜀)
update public.learner_progress set data = '{"xp": "많이", "completedScenarios": {"a": 1}, "challenge": {"day": {"date": "2026-02-30", "cardIds": ["x"], "answers": {"x": true}}}}'
  where user_id = auth.uid();
select pg_temp.assert((select data->>'xp' from public.learner_progress) = '많이', '깨진 스냅샷도 저장된다');
select pg_temp.assert((select xp from public.weekly_activity) = 130, '깨진 스냅샷은 집계에 영향 없음');
-- 한 번에 큰 증가는 상한(500)까지만
update public.learner_progress set data = '{"xp": 100000, "completedScenarios": ["s1"]}' where user_id = auth.uid();
select pg_temp.assert((select xp from public.weekly_activity) = 630, '저장 1회 XP 상한 500');
select pg_temp.assert((select count(*) from public.weekly_activity) = 1, '본인 주간 합계 1행만 보인다');

-- a2(비공개): 시나리오 2건, 40XP
select pg_temp.login('00000000-0000-0000-0000-0000000001a2');
insert into public.learner_progress (user_id, data) values (auth.uid(), '{"xp": 40, "completedScenarios": ["s1", "s2"]}');
select pg_temp.assert((select count(*) from public.weekly_activity) = 1, 'a2는 자기 행만 본다');
select pg_temp.assert((select count(*) from public.profiles) = 1, 'a2는 남의 프로필을 못 읽는다');

-- a3: 이름 공개, 이번 주 활동 없음
select pg_temp.login('00000000-0000-0000-0000-0000000001a3');
update public.profiles set league_opt_in = true where id = auth.uid();

-- b1(B팀, 공개): 3분 도전 + 20XP
select pg_temp.login('00000000-0000-0000-0000-0000000001b1');
update public.profiles set league_opt_in = true, display_name = '이정비' where id = auth.uid();
insert into public.learner_progress (user_id, data)
  values (auth.uid(), jsonb_build_object('xp', 20, 'challenge', pg_temp.daily_done((now() at time zone 'Asia/Seoul')::date)));

-- 읽기: A팀 a2(비공개 본인)가 보는 팀 ----------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000001a2');
select pg_temp.assert((select count(*) from public.my_team_week()) = 1, '팀 합계 1행');
select pg_temp.assert((select team_name from public.my_team_week()) = '발전운영A', '내 팀 이름');
select pg_temp.assert((select member_count from public.my_team_week()) = 3, '팀원 3명');
select pg_temp.assert((select scenarios from public.my_team_week()) = 3, '팀 시나리오 합 3 (a1 1 + a2 2)');
select pg_temp.assert((select daily_days from public.my_team_week()) = 1, '팀 3분 도전 합 1');
select pg_temp.assert((select weekly_goal from public.my_team_week()) is null, '목표 미지정이면 null');
select pg_temp.assert((select my_xp from public.my_team_week()) = 40, '내 이번 주 XP');
select pg_temp.assert((select my_scenarios from public.my_team_week()) = 2, '내 시나리오');
select pg_temp.assert(not (select opted_in from public.my_team_week()), '내 공개 설정 꺼짐');
select pg_temp.assert((select week_start from public.my_team_week()) = date_trunc('week', (now() at time zone 'Asia/Seoul'))::date, '이번 주 월요일(서울)');
-- 순위: 공개 + 이번 주 XP 있는 a1만. 비공개 a2, XP 없는 a3, 다른 팀 b1은 없다
select pg_temp.assert((select count(*) from public.my_team_ranking()) = 1, '순위에는 공개한 활동 팀원만');
select pg_temp.assert((select display_name from public.my_team_ranking()) = '김안전', '공개한 팀원 이름');
select pg_temp.assert((select weekly_xp from public.my_team_ranking()) = 630, '공개한 팀원 주간 XP');
select pg_temp.assert(not (select is_me from public.my_team_ranking()), '내가 아님');
select pg_temp.assert(not exists (select 1 from public.my_team_ranking() where display_name = '이정비'), '다른 팀 이름은 안 보인다');

-- B팀 b1: 자기 팀만, A팀 이름 없음
select pg_temp.login('00000000-0000-0000-0000-0000000001b1');
select pg_temp.assert((select team_name from public.my_team_week()) = '정비B', 'B팀 합계');
select pg_temp.assert((select weekly_goal from public.my_team_week()) = 4, '관리자가 정한 목표');
select pg_temp.assert((select scenarios from public.my_team_week()) = 0, 'B팀 시나리오 0');
select pg_temp.assert((select daily_days from public.my_team_week()) = 1, 'B팀 도전 1');
select pg_temp.assert((select count(*) from public.my_team_ranking()) = 1 and (select is_me from public.my_team_ranking()), 'B팀 순위는 나만');
select pg_temp.assert(not exists (select 1 from public.my_team_ranking() where display_name = '김안전'), 'A팀 이름은 안 보인다');

-- 이름 공개를 끄면 바로 빠진다
select pg_temp.login('00000000-0000-0000-0000-0000000001a1');
update public.profiles set league_opt_in = false where id = auth.uid();
select pg_temp.login('00000000-0000-0000-0000-0000000001a2');
select pg_temp.assert((select count(*) from public.my_team_ranking()) = 0, '공개를 끄면 즉시 순위에서 빠진다');
select pg_temp.assert((select scenarios from public.my_team_week()) = 3, '공개를 꺼도 팀 합계에는 남는다');

-- 소속 없음: 아무것도 없다
select pg_temp.login('00000000-0000-0000-0000-0000000001c1');
select pg_temp.assert((select count(*) from public.my_team_week()) = 0, '소속 없으면 팀 합계 없음');
select pg_temp.assert((select count(*) from public.my_team_ranking()) = 0, '소속 없으면 순위 없음');

-- 관리자: 남의 주간 합계는 못 읽고(학습자와 같음), 소속 지정은 할 수 있다
select pg_temp.login('00000000-0000-0000-0000-0000000001d1');
select pg_temp.assert((select count(*) from public.weekly_activity) = 0, '관리자도 남의 주간 합계는 못 읽는다');
select pg_temp.assert((select count(*) from public.my_team_week()) = 0, '관리자도 자기 팀만 (소속 없음)');
select public.set_member_team('00000000-0000-0000-0000-0000000001b1', '50000000-0000-0000-0000-00000000000a');
select pg_temp.assert((select team_id from public.profiles where id = '00000000-0000-0000-0000-0000000001b1') = '50000000-0000-0000-0000-00000000000a', '관리자가 소속을 옮긴다');
select pg_temp.assert(not (select league_opt_in from public.profiles where id = '00000000-0000-0000-0000-0000000001b1'), '팀이 바뀌면 이름 공개가 꺼진다');
do $$ begin
  update public.weekly_activity set xp = 0;
  raise exception '팀 리그 테스트 실패: 관리자도 주간 합계를 직접 고치면 안 된다';
exception when insufficient_privilege then null; end $$;

-- 비로그인: 아무것도 못 한다 --------------------------------------------
reset role;
set local role anon;
select pg_temp.login('');
do $$ begin
  perform count(*) from public.weekly_activity;
  raise exception '팀 리그 테스트 실패: 익명이 주간 합계를 읽으면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform * from public.my_team_week();
  raise exception '팀 리그 테스트 실패: 익명이 팀 합계를 부르면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform * from public.my_team_ranking();
  raise exception '팀 리그 테스트 실패: 익명이 순위를 부르면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- 보존 기간: 8주 지난 행은 다음 저장 때 지운다 (xp_mark 는 이번 주 행이 이어받음)
insert into public.weekly_activity (user_id, week_start, xp, xp_mark)
  values ('00000000-0000-0000-0000-0000000001a2', date_trunc('week', (now() at time zone 'Asia/Seoul'))::date - 63, 5, 40);
update public.learner_progress set data = '{"xp": 50, "completedScenarios": ["s1", "s2"]}'
  where user_id = '00000000-0000-0000-0000-0000000001a2';
select pg_temp.assert((select count(*) from public.weekly_activity where user_id = '00000000-0000-0000-0000-0000000001a2') = 1, '8주 지난 행 삭제');
select pg_temp.assert((select xp from public.weekly_activity where user_id = '00000000-0000-0000-0000-0000000001a2') = 50, '이번 주 XP 40+10');

rollback;
\o
\echo '팀 리그 테스트 통과'
