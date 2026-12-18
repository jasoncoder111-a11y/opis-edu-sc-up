-- AI 호출 기록·캐시 적중 집계 테스트 (T6.5, 마이그레이션 20261212000034). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: log_ai_calls·rag_cache_count는 service_role만 부른다(학습자·관리자·비로그인 거절). 정해진 열·값만 받는다(질문 같은 다른 칸은 거절).
--       캐시 적중은 서울 날짜 1행에 더해진다. admin_ai_usage가 cache_days와 새 호출 기록을 모아 보여 준다. rag_cache_stats는 직접 못 읽는다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception 'AI 호출 기록 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;

insert into public.invitations (email, role) values
  ('boss@calllog.test', 'admin'),
  ('l1@calllog.test', 'learner');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000009b1', 'boss@calllog.test'),
  ('00000000-0000-0000-0000-0000000009b2', 'l1@calllog.test');

delete from public.ai_call_logs;
delete from public.rag_cache_stats;

-- 권한: service_role만 실행 ------------------------------------------------
select pg_temp.assert(has_function_privilege('service_role', 'public.log_ai_calls(jsonb)', 'execute'), 'service_role은 기록 가능');
select pg_temp.assert(not has_function_privilege('authenticated', 'public.log_ai_calls(jsonb)', 'execute'), '로그인 사용자는 기록 불가');
select pg_temp.assert(not has_function_privilege('anon', 'public.log_ai_calls(jsonb)', 'execute'), '비로그인은 기록 불가');
select pg_temp.assert(has_function_privilege('service_role', 'public.rag_cache_count(int, int)', 'execute'), 'service_role은 캐시 집계 가능');
select pg_temp.assert(not has_function_privilege('authenticated', 'public.rag_cache_count(int, int)', 'execute'), '로그인 사용자는 캐시 집계 불가');
select pg_temp.assert(not has_function_privilege('anon', 'public.rag_cache_count(int, int)', 'execute'), '비로그인은 캐시 집계 불가');

set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000009b2');
do $$ begin
  perform public.log_ai_calls('[{"purpose":"rag","status":"ok"}]');
  raise exception 'AI 호출 기록 테스트 실패: 학습자가 기록을 지어 넣으면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.rag_cache_count(5, 0);
  raise exception 'AI 호출 기록 테스트 실패: 학습자가 적중 수를 늘리면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- 서버: 기록 ---------------------------------------------------------------
set local role service_role;
select public.log_ai_calls('[
  {"purpose":"embedding","status":"ok","latency_ms":120,"tokens_in":12,"tokens_out":null,"error":null},
  {"purpose":"rag","status":"error","latency_ms":800,"tokens_in":300,"tokens_out":40,"error":"bad_citation"},
  {"purpose":"rag","status":"ok","latency_ms":900,"tokens_in":320,"tokens_out":60,"error":null}
]'::jsonb);
select public.log_ai_calls('[{"purpose":"rag","status":"error","latency_ms":30000,"error":"timeout"}]'::jsonb);
select public.rag_cache_count(1, 0);
select public.rag_cache_count(0, 1);
select public.rag_cache_count(0, 1);
select public.rag_cache_count(0, 0);  -- 아무것도 하지 않는다

-- 정해진 열·값이 아니면 거절 (질문 같은 다른 칸, 모르는 용도·오류 코드, 상태와 오류의 불일치, 빈 배열·11행)
do $$ begin
  perform public.log_ai_calls('[{"purpose":"rag","status":"ok","question":"펌프는 왜 멈췄나요?"}]');
  raise exception 'AI 호출 기록 테스트 실패: 다른 칸(question)은 받으면 안 된다';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.log_ai_calls('[{"purpose":"generate","status":"ok"}]');
  raise exception 'AI 호출 기록 테스트 실패: 모르는 용도';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.log_ai_calls('[{"purpose":"rag","status":"error","error":"키 sk-or-v1-xxx 응답 본문"}]');
  raise exception 'AI 호출 기록 테스트 실패: 오류는 정해진 코드만';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.log_ai_calls('[{"purpose":"rag","status":"ok","error":"timeout"}]');
  raise exception 'AI 호출 기록 테스트 실패: 성공에는 오류가 없어야 한다';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.log_ai_calls('[{"purpose":"rag","status":"error"}]');
  raise exception 'AI 호출 기록 테스트 실패: 오류에는 코드가 있어야 한다';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.log_ai_calls('[{"purpose":"rag","status":"ok","latency_ms":-5}]');
  raise exception 'AI 호출 기록 테스트 실패: 음수 지연';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.log_ai_calls('[]');
  raise exception 'AI 호출 기록 테스트 실패: 빈 배열';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.log_ai_calls((select jsonb_agg('{"purpose":"rag","status":"ok"}'::jsonb) from generate_series(1, 11)));
  raise exception 'AI 호출 기록 테스트 실패: 한 번에 11행';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.rag_cache_count(-1, 0);
  raise exception 'AI 호출 기록 테스트 실패: 음수 적중';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.rag_cache_count(1000, 0);
  raise exception 'AI 호출 기록 테스트 실패: 한 번에 너무 많은 적중';
exception when invalid_parameter_value then null; end $$;
reset role;

select pg_temp.assert((select count(*) from public.ai_call_logs) = 4, '기록 4행 (거절된 것은 없음)');
select pg_temp.assert((select count(*) from public.ai_call_logs where profile_id is null) = 4, 'profile_id는 비운다 (환경변수 모델)');
select pg_temp.assert((select count(*) from public.ai_call_logs where purpose = 'embedding' and tokens_out is null and tokens_in = 12) = 1, '임베딩은 입력 토큰만');
select pg_temp.assert((select hits = 1 and misses = 2 from public.rag_cache_stats where day = (now() at time zone 'Asia/Seoul')::date), '오늘 적중 1·빗나감 2');
select pg_temp.assert((select count(*) from public.rag_cache_stats) = 1, '날짜당 1행');

-- 7일 지난 집계는 지운다
insert into public.rag_cache_stats (day, hits, misses) values ((now() at time zone 'Asia/Seoul')::date - 10, 3, 3);
set local role service_role;
select public.rag_cache_count(1, 0);
reset role;
select pg_temp.assert((select count(*) from public.rag_cache_stats) = 1, '7일 지난 행 삭제');

-- 관리자: 대시보드에 보인다 -------------------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000009b1');
select pg_temp.assert((select jsonb_array_length(j->'cache_days') = 1 and (j->'cache_days'->0->>'hits')::int = 2
                         and (j->'cache_days'->0->>'misses')::int = 2 from (select public.admin_ai_usage() as j) r), 'cache_days: 적중 2·빗나감 2');
select pg_temp.assert((select (d->>'calls')::int = 3 and (d->>'errors')::int = 2 and (d->>'tokens_out')::int = 100
                         from (select public.admin_ai_usage() as j) r, jsonb_array_elements(j->'call_days') d where d->>'purpose' = 'rag'),
  'rag 호출 3·오류 2(bad_citation·timeout)·출력 토큰 100');
select pg_temp.assert((select (d->>'calls')::int = 1 from (select public.admin_ai_usage() as j) r, jsonb_array_elements(j->'call_days') d
                         where d->>'purpose' = 'embedding'), 'embedding 호출 1');
-- 집계 표는 관리자도 직접 못 읽는다 (함수로만)
do $$ begin
  perform 1 from public.rag_cache_stats;
  raise exception 'AI 호출 기록 테스트 실패: rag_cache_stats를 직접 읽으면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- 학습자: 대시보드 거절은 그대로 (030)
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000009b2');
do $$ begin
  perform public.admin_ai_usage();
  raise exception 'AI 호출 기록 테스트 실패: 학습자가 보면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

rollback;
\o
\echo 'AI 호출 기록 테스트 통과'
