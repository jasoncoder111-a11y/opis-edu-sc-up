-- AI 호출 로그·한도 대시보드 테스트 (T6.5, 마이그레이션 20261212000030). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 관리자만 admin_ai_usage로 모아 센 값을 보고, 검수자·학습자·비로그인은 거절된다.
--       사용자 id·질문·답변은 나오지 않는다. rag_usage·rag_cache 표 자체는 관리자도 직접 못 읽는다(기존 권한 그대로).
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception 'AI 사용량 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;

insert into public.invitations (email, role) values
  ('boss@usage.test', 'admin'),
  ('rev@usage.test', 'reviewer'),
  ('l1@usage.test', 'learner'),
  ('l2@usage.test', 'learner');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000009a1', 'boss@usage.test'),
  ('00000000-0000-0000-0000-0000000009a2', 'rev@usage.test'),
  ('00000000-0000-0000-0000-0000000009a3', 'l1@usage.test'),
  ('00000000-0000-0000-0000-0000000009a4', 'l2@usage.test');

-- 표를 비우고(트랜잭션 안, 끝에서 되돌림) 정해진 값만 넣는다
delete from public.rag_usage;
delete from public.rag_cache;
delete from public.ai_call_logs;

insert into public.rag_usage (user_id, day, count) values
  ('00000000-0000-0000-0000-0000000009a3', (now() at time zone 'Asia/Seoul')::date, 20),
  ('00000000-0000-0000-0000-0000000009a4', (now() at time zone 'Asia/Seoul')::date, 3),
  ('00000000-0000-0000-0000-0000000009a3', (now() at time zone 'Asia/Seoul')::date - 1, 5),
  ('00000000-0000-0000-0000-0000000009a4', (now() at time zone 'Asia/Seoul')::date - 10, 7);  -- 7일 밖
insert into public.rag_cache (question_hash, event_id, answer, citations, created_at) values
  ('h1', null, '비밀 답변 하나', '[]', now()),
  ('h2', null, '비밀 답변 둘', '[]', now() - interval '30 days');
insert into public.ai_call_logs (purpose, status, latency_ms, tokens_in, tokens_out, error, created_at) values
  ('rag', 'ok', 100, 10, 5, null, now()),
  ('rag', 'ok', 300, 20, 15, null, now()),
  ('rag', 'error', null, null, null, 'rate_limit 429', now()),
  ('generate', 'ok', 900, 100, 50, null, now() - interval '20 days');  -- 7일 밖

-- 관리자: 모아 센 값을 본다 --------------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000009a1');
select pg_temp.assert((select (j->>'today')::date = (now() at time zone 'Asia/Seoul')::date from (select public.admin_ai_usage() as j) r), '오늘은 서울 날짜');
select pg_temp.assert((select jsonb_array_length(j->'rag_days') = 2 from (select public.admin_ai_usage() as j) r), 'RAG 날짜는 최근 7일만 (2일)');
select pg_temp.assert((select (j->'rag_days'->1->>'calls')::int = 23 and (j->'rag_days'->1->>'users')::int = 2
                         and (j->'rag_days'->1->>'at_limit')::int = 1 from (select public.admin_ai_usage() as j) r), '오늘: 23회·2명·한도 다 쓴 1명');
select pg_temp.assert((select (j->'rag_days'->0->>'calls')::int = 5 and (j->'rag_days'->0->>'at_limit')::int = 0 from (select public.admin_ai_usage() as j) r), '어제: 5회');
select pg_temp.assert((select j->'rag_today_counts' = '[20, 3]'::jsonb from (select public.admin_ai_usage() as j) r), '오늘 사람별 횟수는 많은 순 숫자만');
select pg_temp.assert((select (j->>'cache_entries')::int = 2 and (j->>'cache_new_7d')::int = 1 from (select public.admin_ai_usage() as j) r), '캐시: 저장 2개, 최근 7일 1개');
select pg_temp.assert((select jsonb_array_length(j->'call_days') = 1 from (select public.admin_ai_usage() as j) r), '호출 기록은 최근 7일만 (rag 하루)');
select pg_temp.assert((select (j->'call_days'->0->>'calls')::int = 3 and (j->'call_days'->0->>'errors')::int = 1
                         and (j->'call_days'->0->>'latency_ms_sum')::int = 400 and (j->'call_days'->0->>'latency_n')::int = 2
                         and (j->'call_days'->0->>'tokens_in')::int = 30 and (j->'call_days'->0->>'tokens_out')::int = 20 from (select public.admin_ai_usage() as j) r),
  '호출 3·오류 1·지연 합 400ms(2행)·토큰 합');
select pg_temp.assert((select jsonb_array_length(j->'recent_errors') = 1 and j->'recent_errors'->0->>'error' = 'rate_limit 429' from (select public.admin_ai_usage() as j) r), '최근 오류');
-- 사용자 id·답변 글은 나오지 않는다
select pg_temp.assert((select position('0000000009a3' in j::text) = 0 and position('비밀 답변' in j::text) = 0 from (select public.admin_ai_usage() as j) r), '사용자 id·답변 없음');
-- 표 자체는 관리자도 직접 못 읽는다 (함수로만)
do $$ begin
  perform 1 from public.rag_usage;
  raise exception 'AI 사용량 테스트 실패: rag_usage를 직접 읽으면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform 1 from public.rag_cache;
  raise exception 'AI 사용량 테스트 실패: rag_cache를 직접 읽으면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- 검수자: 거절 ---------------------------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000009a2');
do $$ begin
  perform public.admin_ai_usage();
  raise exception 'AI 사용량 테스트 실패: 검수자가 보면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- 학습자: 거절 ---------------------------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000009a3');
do $$ begin
  perform public.admin_ai_usage();
  raise exception 'AI 사용량 테스트 실패: 학습자가 보면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- 비로그인: 함수 실행 권한이 없다 --------------------------------------
select pg_temp.assert(not has_function_privilege('anon', 'public.admin_ai_usage()', 'execute'), '비로그인은 실행 불가');
set local role anon;
select pg_temp.login('');
do $$ begin
  perform public.admin_ai_usage();
  raise exception 'AI 사용량 테스트 실패: 비로그인이 보면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

rollback;
\o
\echo 'AI 사용량 테스트 통과'
