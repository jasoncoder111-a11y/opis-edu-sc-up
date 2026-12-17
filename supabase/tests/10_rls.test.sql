-- RLS 정책 테스트 (T1.5). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 사용자 3명(learner/reviewer/admin)과 게시·미게시 콘텐츠로 역할별 접근을 확인한다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

-- 가입 제한(20261212000011) 때문에 시험 계정 도메인을 이 트랜잭션 안에서만 허용한다
insert into public.allowed_email_domains (domain) values ('example.com');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'learner@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'reviewer@example.com'),
  ('00000000-0000-0000-0000-00000000000c', 'admin@example.com'),
  ('00000000-0000-0000-0000-00000000000d', 'other@example.com');
update public.profiles set role = 'reviewer' where id = '00000000-0000-0000-0000-00000000000b';
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000c';

-- 미게시 사건 1건 + 게시 사건에 게시·초안 시나리오
insert into public.events (id, title, unit, event_date, status)
  values ('10000000-0000-0000-0000-000000000001', '초안 사건', '테스트호기', '2026-01-01', 'draft');
insert into public.scenarios (id, event_id, job_mode, title, status)
  select '20000000-0000-0000-0000-000000000001', id, 'operator', '게시 시나리오', 'published'
  from public.events where opis_event_seqn = 1029;
insert into public.scenarios (id, event_id, job_mode, title, status)
  select '20000000-0000-0000-0000-000000000002', id, 'operator', '초안 시나리오', 'draft'
  from public.events where opis_event_seqn = 1029;
insert into public.scenes (id, scenario_id, seq, narrative, status)
  values ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 1, '장면', 'published');
insert into public.choices (id, scene_id, label, is_best, status)
  values ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'A', true, 'published');
insert into public.ai_profiles (name, provider_type, base_url, model, purpose)
  values ('test', 'external', 'https://example.invalid', 'm', array['generate']);
insert into public.xp_ledger (user_id, amount, reason)
  values ('00000000-0000-0000-0000-00000000000d', 50, 'seed');

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception 'RLS 테스트 실패: %', msg; end if; end $$;

-- 기대 사건·문서 수는 시드(supabase/seed.sql = data/index.csv)에서 센다. 주 1회 수집(collect.yml)으로 사건이 늘어도
-- 이 파일을 고치지 않는다. 슈퍼유저(RLS 무시)로 센 값을 psql 변수에 담아 역할별로 보이는 수와 비교한다.
select (select count(*) from public.events where status = 'published') as published_events,
       (select count(*) from public.events) as all_events,
       (select count(*) from public.documents d join public.events e on e.id = d.event_id
         where e.status = 'published') as published_documents
\gset
-- 비교가 의미 있으려면 게시 사건·문서가 있고, 미게시 사건(위의 초안)이 따로 있어야 한다
select pg_temp.assert(:published_events > 0 and :published_documents > 0, '시드에 게시 사건·문서가 있다');
select pg_temp.assert(:all_events > :published_events, '미게시 사건이 따로 있다');

-- 익명: 아무것도 못 읽는다 ------------------------------------------
set local role anon;
do $$ begin
  perform count(*) from public.events;
  raise exception 'RLS 테스트 실패: anon은 사건 표에 권한이 없어야 한다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.scene_choice_stats('30000000-0000-0000-0000-000000000001');
  raise exception 'RLS 테스트 실패: anon이 동료 통계를 부를 수 있으면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.is_admin();
  raise exception 'RLS 테스트 실패: anon이 역할 함수를 부를 수 있으면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- learner ----------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.assert((select count(*) from public.events) = :published_events, 'learner는 게시 사건만 전부');
select pg_temp.assert((select count(*) from public.events where status <> 'published') = 0, 'learner는 미게시 사건을 못 본다');
select pg_temp.assert((select count(*) from public.documents) = :published_documents, 'learner는 게시 사건의 문서만 전부');
select pg_temp.assert((select count(*) from public.scenarios) = 1, 'learner는 게시 시나리오만');
select pg_temp.assert((select count(*) from public.choices) = 1, 'learner는 게시 선택지 읽기');
select pg_temp.assert((select count(*) from public.ai_profiles) = 0, 'learner는 AI 프로필 접근 불가');
select pg_temp.assert((select count(*) from public.xp_ledger) = 0, 'learner는 남의 XP를 못 본다');
select pg_temp.assert((select count(*) from public.profiles) = 1, 'learner는 본인 프로필만');
select pg_temp.assert((select role from public.profiles) = 'learner', '기본 역할은 learner');

-- 본인 학습 기록 쓰기는 되고, 남의 이름으로는 안 된다
insert into public.attempts (user_id, scenario_id)
  values ('00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000001');
insert into public.notes (user_id, kind, body) values ('00000000-0000-0000-0000-00000000000a', 'memo', '메모');
do $$ begin
  insert into public.notes (user_id, kind, body) values ('00000000-0000-0000-0000-00000000000d', 'memo', 'x');
  raise exception 'RLS 테스트 실패: 남의 노트를 쓸 수 있으면 안 된다';
exception when insufficient_privilege then null; end $$;
-- XP는 직접 못 쓴다 (서버만)
do $$ begin
  insert into public.xp_ledger (user_id, amount, reason) values ('00000000-0000-0000-0000-00000000000a', 999, 'cheat');
  raise exception 'RLS 테스트 실패: XP를 직접 쓸 수 있으면 안 된다';
exception when insufficient_privilege then null; end $$;
-- 자기 역할을 올릴 수 없다
do $$ begin
  update public.profiles set role = 'admin' where id = auth.uid();
  raise exception 'RLS 테스트 실패: 역할을 스스로 바꿀 수 있으면 안 된다';
exception when insufficient_privilege then null; end $$;
update public.profiles set job_mode = 'maintenance' where id = auth.uid();
select pg_temp.assert((select job_mode from public.profiles) = 'maintenance', 'learner는 직무 모드를 바꿀 수 있다');
-- 검수 기록 불가
do $$ begin
  insert into public.reviews (target_type, target_id, reviewer_id, decision)
    values ('scenario', '20000000-0000-0000-0000-000000000002', auth.uid(), 'approve');
  raise exception 'RLS 테스트 실패: learner가 검수할 수 있으면 안 된다';
exception when insufficient_privilege then null; end $$;
-- 동료 통계는 집계만 보인다
select pg_temp.assert((select count(*) from public.scene_choice_stats('30000000-0000-0000-0000-000000000001')) = 1, '동료 통계 함수 읽기');
reset role;

-- 다른 learner는 앞 사용자의 기록을 못 본다
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', true);
select pg_temp.assert((select count(*) from public.attempts) = 0, '남의 시도는 안 보인다');
select pg_temp.assert((select count(*) from public.notes) = 0, '남의 노트는 안 보인다');
select pg_temp.assert((select count(*) from public.xp_ledger) = 1, '본인 XP는 보인다');
reset role;

-- reviewer ---------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', true);
select pg_temp.assert((select count(*) from public.events) = :all_events, 'reviewer는 미게시 사건까지 전부');
select pg_temp.assert((select count(*) from public.scenarios) = 2, 'reviewer는 초안 시나리오까지');
select pg_temp.assert((select count(*) from public.ai_profiles) = 0, 'reviewer는 AI 프로필 접근 불가');
select pg_temp.assert((select count(*) from public.attempts) = 0, 'reviewer는 남의 학습 기록을 못 본다');
insert into public.reviews (target_type, target_id, reviewer_id, decision, reason_code)
  values ('scenario', '20000000-0000-0000-0000-000000000002', auth.uid(), 'request_changes', 'citation');
-- 상태는 검수 함수로만 (021): 직접 바꾸면 거절, 상태가 아닌 열은 고칠 수 있다
do $$ begin
  update public.scenarios set status = 'review' where id = '20000000-0000-0000-0000-000000000002';
  raise exception 'RLS 테스트 실패: reviewer가 상태를 직접 바꾸면 안 된다';
exception when insufficient_privilege then null; end $$;
update public.scenarios set title = '초안 시나리오(고침)' where id = '20000000-0000-0000-0000-000000000002';
select pg_temp.assert((select status || '/' || title from public.scenarios where id = '20000000-0000-0000-0000-000000000002') = 'draft/초안 시나리오(고침)', 'reviewer는 상태 말고 내용만 고친다');
reset role;

-- admin ------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', true);
select pg_temp.assert((select count(*) from public.ai_profiles) = 1, 'admin은 AI 프로필 접근');
select pg_temp.assert((select count(*) from public.attempts) = 1, 'admin은 학습 기록 읽기');
select pg_temp.assert((select count(*) from public.profiles) = 4, 'admin은 모든 프로필 읽기');
reset role;

-- 학습 진도 스냅샷: 본인 행만 쓰고 읽는다 (admin은 읽기) -------
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
insert into public.learner_progress (user_id, data) values ('00000000-0000-0000-0000-00000000000a', '{"xp": 10}');
update public.learner_progress set data = '{"xp": 20}' where user_id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.assert((select (data->>'xp')::int from public.learner_progress) = 20, 'learner는 본인 진도를 저장한다');
do $$ begin
  insert into public.learner_progress (user_id, data) values ('00000000-0000-0000-0000-00000000000d', '{}');
  raise exception 'RLS 테스트 실패: 남의 진도를 쓸 수 없어야 한다';
exception when insufficient_privilege then null;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', true);
select pg_temp.assert((select count(*) from public.learner_progress) = 0, '다른 learner는 남의 진도를 못 읽는다');
update public.learner_progress set data = '{"xp": 999}';
reset role;
select pg_temp.assert((select (data->>'xp')::int from public.learner_progress) = 20, '다른 learner는 남의 진도를 못 고친다');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', true);
select pg_temp.assert((select count(*) from public.learner_progress) = 1, 'admin은 진도를 읽는다');
reset role;
set local role anon;
do $$ begin
  perform count(*) from public.learner_progress;
  raise exception 'RLS 테스트 실패: anon은 진도 표에 권한이 없어야 한다';
exception when insufficient_privilege then null;
end $$;
reset role;

-- 그림 저장소: 게시 그림만 learner가 읽고, anon은 못 읽는다 ------
insert into storage.objects (bucket_id, name) values
  ('figures', 'test/published.png'), ('figures', 'test/draft.png');
insert into public.figures (event_id, storage_path, status, source_name)
  select id, 'test/published.png', 'published', 'test-published.png' from public.events where status = 'published' limit 1;
insert into public.figures (event_id, storage_path, status, source_name)
  select id, 'test/draft.png', 'draft', 'test-draft.png' from public.events where status = 'published' limit 1;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'figures') = 1, 'learner는 게시 그림 객체만 읽는다');
reset role;
set local role anon;
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'figures') = 0, 'anon은 그림 객체를 못 읽는다');
reset role;

-- 그림 검수(/admin/figures): learner는 그림 상태를 못 바꾸고, admin은 초안을 보고 게시한다 ----
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
update public.figures set status = 'published' where source_name = 'test-draft.png';
update public.figures set status = 'draft' where source_name = 'test-published.png';
update public.figures set qa_status = 'passed' where source_name = 'test-published.png';
reset role;
select pg_temp.assert((select status from public.figures where source_name = 'test-draft.png') = 'draft', 'learner는 초안 그림을 게시할 수 없다');
select pg_temp.assert((select qa_status from public.figures where source_name = 'test-published.png') = 'pending', 'learner는 그림 검수 상태를 바꿀 수 없다');
select pg_temp.assert((select status from public.figures where source_name = 'test-published.png') = 'published', 'learner는 게시 그림을 내릴 수 없다');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', true);
select pg_temp.assert((select count(*) from public.figures where source_name in ('test-draft.png', 'test-published.png')) = 2, 'admin은 초안 그림도 읽는다');
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'figures') = 2, 'admin은 초안 그림 객체도 읽는다(서명 URL)');
-- 게시 = 관리자 육안 검수: status와 qa_status를 함께 쓴다 (figureStatusPatch)
update public.figures set status = 'published', qa_status = 'passed' where source_name = 'test-draft.png';
select pg_temp.assert((select status from public.figures where source_name = 'test-draft.png') = 'published', 'admin은 그림을 게시한다');
select pg_temp.assert((select qa_status from public.figures where source_name = 'test-draft.png') = 'passed', 'admin은 게시하며 검수 통과로 기록한다');
-- 사건 단위 "모두 게시": 게시됐지만 검수 전인 그림도 검수 통과로 바뀐다
update public.figures set status = 'published', qa_status = 'passed'
  where event_id = (select event_id from public.figures where source_name = 'test-published.png')
    and source_name in ('test-draft.png', 'test-published.png')
    and (status <> 'published' or qa_status <> 'passed');
select pg_temp.assert((select qa_status from public.figures where source_name = 'test-published.png') = 'passed', 'admin 모두 게시는 게시됐지만 검수 전인 그림도 검수 통과로 기록한다');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.assert((select count(*) from public.figures where source_name in ('test-draft.png', 'test-published.png') and qa_status = 'passed') = 2, 'learner는 게시·검수된 그림을 읽는다');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', true);
update public.figures set status = 'review' where source_name = 'test-draft.png';
select pg_temp.assert((select status from public.figures where source_name = 'test-draft.png') = 'review', 'admin은 그림을 보류한다');
select pg_temp.assert((select qa_status from public.figures where source_name = 'test-draft.png') = 'passed', '보류로 되돌려도 검수 상태는 그대로 둔다');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.assert((select count(*) from public.figures where source_name = 'test-draft.png') = 0, 'learner는 보류한 그림을 못 읽는다 (검수 상태와 무관)');
reset role;

-- 시나리오 검수(/admin/scenarios, 20261212000012): 적재된 검수 대기 초안 → 스태프 게시·반려·내리기 ----
-- 적재(pipeline/load.py)처럼 DB 소유자로 검수 대기 시나리오 1건(v2) + 장면 1 + 선택지 2를 넣는다
insert into public.scenarios (id, event_id, job_mode, title, status, qa_status, qa_iterations, version, cause_chain, lessons)
  select '20000000-0000-0000-0000-000000000003', id, 'operator', '검수 대기 시나리오', 'review', 'needs_attention', 3, 2,
    array['원인'], array['교훈']
  from public.events where opis_event_seqn = 1029;
insert into public.scenes (id, scenario_id, seq, narrative, status)
  values ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000003', 1, '대기 장면', 'review');
insert into public.choices (id, scene_id, seq, label, is_best, status, evidence) values
  ('40000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000003', 1, 'A', true, 'review', array['원문 발췌']),
  ('40000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000003', 2, 'B', false, 'review', '{}');
insert into public.qa_runs (target_type, target_id, iteration, scores, feedback, passed, generator_model, evaluator_model, rule_problems, warnings)
  values ('scenario', '20000000-0000-0000-0000-000000000003', 1, '{"citation": 3}', '인용 보강 필요', false, 'gen/m', 'eval/m', '["s1: 인용 없음"]', '[]');

-- learner: 검수 대기 시나리오·장면·선택지·검수루프 기록은 안 보이고, 검수 동작도 못 한다
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.assert((select count(*) from public.scenarios) = 1, 'learner는 검수 대기 시나리오를 못 본다 (게시 1건만)');
select pg_temp.assert((select count(*) from public.scenes where scenario_id = '20000000-0000-0000-0000-000000000003') = 0, 'learner는 검수 대기 장면을 못 본다');
select pg_temp.assert((select count(*) from public.choices where scene_id = '30000000-0000-0000-0000-000000000003') = 0, 'learner는 검수 대기 선택지를 못 본다');
select pg_temp.assert((select count(*) from public.qa_runs) = 0, 'learner는 검수루프 기록을 못 본다');
do $$ begin
  perform public.review_scenario('20000000-0000-0000-0000-000000000003', 'publish', null);
  raise exception 'RLS 테스트 실패: learner가 시나리오를 게시할 수 있으면 안 된다';
exception when insufficient_privilege then null; end $$;
update public.scenarios set status = 'published' where id = '20000000-0000-0000-0000-000000000003';
reset role;
select pg_temp.assert((select status from public.scenarios where id = '20000000-0000-0000-0000-000000000003') = 'review', 'learner는 시나리오 상태를 직접 못 바꾼다');
set local role anon;
do $$ begin
  perform public.review_scenario('20000000-0000-0000-0000-000000000003', 'publish', null);
  raise exception 'RLS 테스트 실패: anon이 검수 함수를 부를 수 있으면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- reviewer: 검수루프 기록을 읽고, 사유 없는 반려는 거절되며, 사유를 적어 반려한다
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', true);
select pg_temp.assert((select count(*) from public.qa_runs where target_id = '20000000-0000-0000-0000-000000000003') = 1, 'reviewer는 검수루프 기록을 읽는다');
do $$ begin
  perform public.review_scenario('20000000-0000-0000-0000-000000000003', 'send_back', '  ');
  raise exception 'RLS 테스트 실패: 사유 없는 반려는 거절돼야 한다';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.review_scenario('20000000-0000-0000-0000-000000000003', 'unpublish', null);
  raise exception 'RLS 테스트 실패: 게시 전 시나리오는 내릴 수 없어야 한다';
exception when invalid_parameter_value then null; end $$;
select pg_temp.assert(public.review_scenario('20000000-0000-0000-0000-000000000003', 'send_back', '3쪽 인용을 확인해 주세요') = 'draft', 'reviewer는 사유를 적어 반려한다');
select pg_temp.assert((select status from public.scenarios where id = '20000000-0000-0000-0000-000000000003') = 'draft', '반려하면 초안으로');
select pg_temp.assert((select count(*) from public.reviews where target_id = '20000000-0000-0000-0000-000000000003'
  and decision = 'request_changes' and comment = '3쪽 인용을 확인해 주세요' and reviewer_id = auth.uid()) = 1, '반려 기록에 사유가 남는다');
-- 첫 승인(관리자)은 게시하지 않고 1/2로 남는다 (2인 승인, 20261212000026. 자세한 시험은 95_two_approvals)
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', true);
select pg_temp.assert(public.review_scenario('20000000-0000-0000-0000-000000000003', 'publish', null) = 'approved_once', '첫 승인은 게시하지 않는다');
select pg_temp.assert((select status from public.scenarios where id = '20000000-0000-0000-0000-000000000001') = 'published', '첫 승인 때 이전 게시본은 그대로');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', true);
-- 두 번째 승인 → 게시: 시나리오·장면·선택지가 함께 게시되고, 같은 사건·직무의 이전 게시본(…0001)은 내려간다
select pg_temp.assert(public.review_scenario('20000000-0000-0000-0000-000000000003', 'publish', '확인함') = 'published', 'reviewer는 게시한다');
select pg_temp.assert((select reviewed_at is not null from public.scenarios where id = '20000000-0000-0000-0000-000000000003'), '게시하면 사람 검수 시각을 남긴다');
select pg_temp.assert((select qa_status from public.scenarios where id = '20000000-0000-0000-0000-000000000003') = 'needs_attention', '게시해도 AI 검수 결과(qa_status)는 그대로 둔다');
select pg_temp.assert((select count(*) from public.choices where scene_id = '30000000-0000-0000-0000-000000000003' and status = 'published') = 2, '선택지도 함께 게시');
select pg_temp.assert((select status from public.scenarios where id = '20000000-0000-0000-0000-000000000001') = 'draft', '같은 사건·직무의 이전 게시본은 내려간다');
select pg_temp.assert((select count(*) from public.reviews where target_id = '20000000-0000-0000-0000-000000000001' and decision = 'unpublish') = 1, '이전 게시본 내림도 기록한다');
reset role;

-- learner: 사람이 게시한 시나리오와 장면·선택지가 보인다
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.assert((select count(*) from public.scenarios) = 1
  and (select id from public.scenarios) = '20000000-0000-0000-0000-000000000003', 'learner는 새로 게시된 시나리오만 본다');
select pg_temp.assert((select count(*) from public.choices where scene_id = '30000000-0000-0000-0000-000000000003') = 2, 'learner는 게시된 선택지를 본다');
select pg_temp.assert((select count(*) from public.reviews) = 0, 'learner는 검수 기록을 못 본다');
reset role;

-- admin: 내리면 검수 대기열로 돌아가고 학습자에게서 사라진다
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', true);
select pg_temp.assert(public.review_scenario('20000000-0000-0000-0000-000000000003', 'unpublish', null) = 'review', 'admin은 게시를 내린다');
select pg_temp.assert((select reviewed_at is null from public.scenarios where id = '20000000-0000-0000-0000-000000000003'), '내리면 사람 검수 시각을 비운다');
do $$ begin
  perform public.review_scenario('20000000-0000-0000-0000-000000000003', 'delete', null);
  raise exception 'RLS 테스트 실패: 알 수 없는 동작은 거절돼야 한다';
exception when invalid_parameter_value then null; end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.assert((select count(*) from public.scenarios) = 0, '내린 시나리오는 learner에게 안 보인다');
select pg_temp.assert((select count(*) from public.choices where scene_id = '30000000-0000-0000-0000-000000000003') = 0, '내린 시나리오의 선택지도 안 보인다');
reset role;

rollback;
\o
\echo 'RLS 테스트 통과'

