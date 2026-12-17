-- 시나리오 2인 승인 테스트 (T6.3, 마이그레이션 20261212000026). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 첫 승인은 게시하지 않고, 같은 사람은 몇 번 눌러도 1명, 다른 사람이 승인하면 게시된다.
--       내용 고치기·재적재식 교체·직접 갱신·반려·게시 내리기 뒤에는 앞선 승인이 무효다. 옛 화면에서 누른 승인은 거절한다.
--       (동시 승인·실제 재적재는 pipeline/tests/test_load_db.py)
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '2인 승인 테스트 실패: %', msg; end if; end $$;
create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;
-- SQL이 그 오류 코드로 거절되는지
create function pg_temp.refused(q text, code text) returns boolean language plpgsql as
$$ begin execute q; return false; exception when others then return sqlstate = code; end $$;
-- 지금 시나리오 상태: 상태/첫 승인자 끝 2자리
create function pg_temp.state() returns text language sql as
$$ select status || '/' || coalesce(right(first_approved_by::text, 2), '-') from public.scenarios where id = '91000000-0000-0000-0000-000000000001' $$;
create function pg_temp.approve(rev int default null) returns text language sql as
$$ select public.review_scenario('91000000-0000-0000-0000-000000000001', 'publish', null, rev) $$;

insert into public.allowed_email_domains (domain) values ('two.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000009a1', 'rev1@two.test'),
  ('00000000-0000-0000-0000-0000000009a2', 'rev2@two.test'),
  ('00000000-0000-0000-0000-0000000009a3', 'learner@two.test');
update public.profiles set role = 'reviewer' where id in ('00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-0000000009a2');
insert into public.events (id, source_folder, event_date, unit, title, status) values
  ('90000000-0000-0000-0000-0000000000e1', 'two-test-e1', '2025-05-01', '승인1호기', '승인 사건', 'published');
insert into public.scenarios (id, event_id, job_mode, title, status) values
  ('91000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-0000000000e1', 'operator', '승인 시나리오', 'draft');
insert into public.scenes (id, scenario_id, seq, narrative, status) values
  ('92000000-0000-0000-0000-000000000001', '91000000-0000-0000-0000-000000000001', 1, '장면', 'draft');
insert into public.choices (id, scene_id, label, is_best, status) values
  ('93000000-0000-0000-0000-000000000001', '92000000-0000-0000-0000-000000000001', 'A', true, 'draft');

-- 첫 승인: 게시하지 않고 검수 대기에 1/2로 남는다 ------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000009a1');
select pg_temp.assert(pg_temp.approve() = 'approved_once', '첫 승인은 게시하지 않는다 (인자 3개로 부르는 이전 앱 포함)');
select pg_temp.assert(pg_temp.state() = 'review/a1', '첫 승인 뒤 검수 대기, 승인자 기록');
select pg_temp.assert((select status from public.choices where id = '93000000-0000-0000-0000-000000000001') = 'review', '선택지도 게시 전');
-- 같은 사람이 다시 승인해도 1명
select pg_temp.assert(pg_temp.approve() = 'approved_once' and pg_temp.state() = 'review/a1', '같은 사람 두 번은 1명');
select pg_temp.assert((select count(*) from public.reviews where target_id = '91000000-0000-0000-0000-000000000001') = 1, '다시 누른 승인은 기록을 늘리지 않는다');
-- 승인 상태 직접 변경 금지 (권한은 늘지 않는다)
select pg_temp.assert(pg_temp.refused($q$update public.scenarios set first_approved_by = '00000000-0000-0000-0000-0000000009a2'$q$, '42501'), '첫 승인자를 직접 못 바꾼다');
select pg_temp.assert(pg_temp.refused($q$update public.scenarios set content_rev = 0$q$, '42501'), '내용 번호를 직접 못 바꾼다');
-- 남의 이름으로 승인 기록을 넣지 못하고, 내 이름의 승인 기록을 넣어도 승인 수는 그대로
select pg_temp.assert(pg_temp.refused($q$insert into public.reviews (target_type, target_id, reviewer_id, decision)
  values ('scenario', '91000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000009a2', 'first_approve')$q$, '42501'), '남의 승인 기록 거절');
-- 학습자: 승인 불가, 1/2 시나리오는 안 보임
select pg_temp.login('00000000-0000-0000-0000-0000000009a3');
select pg_temp.assert(pg_temp.refused($q$select pg_temp.approve()$q$, '42501'), '학습자 승인 거절');
select pg_temp.assert((select count(*) from public.scenarios where id = '91000000-0000-0000-0000-000000000001') = 0, '1/2 승인은 학습자에게 안 보인다');

-- 내용 고치기(edit_content) → 무효, 같은 값이면 유지 ---------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000009a2');
select public.edit_content('scenes', '92000000-0000-0000-0000-000000000001', 'narrative', to_jsonb('장면'::text));
select pg_temp.assert(pg_temp.state() = 'review/a1', '같은 값 저장은 승인을 지우지 않는다');
select public.edit_content('scenes', '92000000-0000-0000-0000-000000000001', 'narrative', to_jsonb('장면 고침'::text));
select pg_temp.assert(pg_temp.state() = 'review/-', '장면을 고치면 앞선 승인 무효');
select pg_temp.assert(pg_temp.approve() = 'approved_once' and pg_temp.state() = 'review/a2', '무효 뒤 승인은 다시 첫 승인');
select public.edit_content('choices', '93000000-0000-0000-0000-000000000001', 'label', to_jsonb('A 고침'::text));
select pg_temp.assert(pg_temp.state() = 'review/-', '선택지를 고치면 앞선 승인 무효');
-- edit_content를 거치지 않은 직접 갱신(RLS가 허용하는 내용 열)도 무효
select pg_temp.approve();
update public.scenes set question = '무엇을 할까요?' where id = '92000000-0000-0000-0000-000000000001';
select pg_temp.assert(pg_temp.state() = 'review/-', '장면 직접 갱신도 무효');
select pg_temp.approve();
update public.scenarios set title = '승인 시나리오(고침)' where id = '91000000-0000-0000-0000-000000000001';
select pg_temp.assert(pg_temp.state() = 'review/-', '제목 직접 갱신도 무효');

-- 반려 → 무효 ---------------------------------------------------------------
select pg_temp.approve();
select pg_temp.login('00000000-0000-0000-0000-0000000009a1');
select public.review_scenario('91000000-0000-0000-0000-000000000001', 'send_back', '3쪽 확인');
select pg_temp.assert(pg_temp.state() = 'draft/-', '반려하면 앞선 승인 무효');

-- 재적재식 교체(DB 소유자가 장면을 지우고 다시 넣음, 내용이 같아도) → 무효 ----------
select pg_temp.approve();
reset role;
delete from public.scenes where scenario_id = '91000000-0000-0000-0000-000000000001';
insert into public.scenes (id, scenario_id, seq, narrative, status) values
  ('92000000-0000-0000-0000-000000000002', '91000000-0000-0000-0000-000000000001', 1, '새 장면', 'review');
insert into public.choices (scene_id, label, is_best, status) values ('92000000-0000-0000-0000-000000000002', 'B', true, 'review');
select pg_temp.assert(pg_temp.state() = 'review/-', '장면 교체 뒤 앞선 승인 무효');

-- 옛 화면에서 누른 승인은 거절, 지금 번호면 통과 → 두 번째 사람이 게시 ----------------
create temp table rev as select content_rev as n from public.scenarios where id = '91000000-0000-0000-0000-000000000001';
grant select on rev to authenticated;
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000009a1');
select pg_temp.assert(pg_temp.refused($q$select pg_temp.approve((select n - 1 from rev))$q$, '55000'), '옛 화면의 첫 승인 거절');
select pg_temp.assert(pg_temp.approve((select n from rev)) = 'approved_once', '지금 내용 첫 승인');
select pg_temp.login('00000000-0000-0000-0000-0000000009a2');
select pg_temp.assert(pg_temp.refused($q$select pg_temp.approve((select n - 1 from rev))$q$, '55000'), '옛 화면의 두 번째 승인 거절');
select pg_temp.assert(pg_temp.approve((select n from rev)) = 'published', '승인해도 번호는 그대로 → 두 번째 사람 승인으로 게시');
select pg_temp.assert(pg_temp.state() = 'published/-', '게시 상태');
select pg_temp.assert((select reviewed_at is not null from public.scenarios where id = '91000000-0000-0000-0000-000000000001'), '사람 검수 시각');
select pg_temp.assert((select bool_and(c.status = 'published' and s.status = 'published') from public.scenes s join public.choices c on c.scene_id = s.id
  where s.scenario_id = '91000000-0000-0000-0000-000000000001'), '장면·선택지 게시');
select pg_temp.assert((select count(*) from public.reviews where target_id = '91000000-0000-0000-0000-000000000001' and decision = 'approve') = 1, '게시로 이어진 승인만 approve');
select pg_temp.assert(pg_temp.refused($q$select pg_temp.approve()$q$, '22023'), '게시된 뒤 승인은 거절');

-- 게시 중 고치기는 지금처럼 게시 유지 ------------------------------------------
select public.edit_content('scenes', '92000000-0000-0000-0000-000000000002', 'narrative', to_jsonb('게시 중 고침'::text));
select pg_temp.assert(pg_temp.state() = 'published/-', '게시 중 고쳐도 게시 유지');

-- 게시 내리기 → 처음부터 다시 2명 ----------------------------------------------
select public.review_scenario('91000000-0000-0000-0000-000000000001', 'unpublish');
select pg_temp.assert(pg_temp.state() = 'review/-', '내리면 승인 없음');
select pg_temp.assert(pg_temp.approve() = 'approved_once', '내린 뒤에는 한 명 승인으로 게시되지 않는다');

reset role;
-- 첫 승인자 계정이 지워지면 그 승인도 사라진다
delete from auth.users where id = '00000000-0000-0000-0000-0000000009a2';
select pg_temp.assert(pg_temp.state() = 'review/-', '지워진 계정의 승인은 세지 않는다');

rollback;
\o
\echo '2인 승인 테스트 통과'
