-- RAG 일일 한도·답변 캐시 테스트 (T4.4, 마이그레이션 20261212000015 + 017의 rag_cache_put). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 하루 20회를 넘지 않고 자기 것만 쓴다, 캐시는 서버(service_role)만 읽고 쓴다, 검수자 답변은 저장하지 않는다,
--       게시 취소되면 캐시가 비워진다, 인용에 사건이 없는 예전 답은 새 답으로 바뀐다. search_chunks(014)에는 기대지 않는다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception 'RAG 한도 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;

insert into public.allowed_email_domains (domain) values ('rag.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000002a1', 'a1@rag.test'),   -- 학습자
  ('00000000-0000-0000-0000-0000000002a2', 'a2@rag.test'),   -- 다른 학습자
  ('00000000-0000-0000-0000-0000000002b1', 'r1@rag.test');   -- 검수자
update public.profiles set role = 'reviewer' where id = '00000000-0000-0000-0000-0000000002b1';

-- 일일 한도: 학습자 --------------------------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000002a1');
select pg_temp.assert(public.rag_remaining() = 20, '처음에는 20회 남음');
select pg_temp.assert((select allowed and remaining = 19 from public.rag_use()), '1회 쓰면 19회 남음');
select pg_temp.assert(public.rag_remaining() = 19, '남은 횟수 보기는 쓰지 않는다');
do $$ begin for i in 1..19 loop perform public.rag_use(); end loop; end $$;
select pg_temp.assert(public.rag_remaining() = 0, '20회를 모두 씀');
select pg_temp.assert((select not allowed and remaining = 0 from public.rag_use()), '21번째는 막힌다');
select pg_temp.assert(public.rag_remaining() = 0, '막혀도 0 아래로 가지 않는다');

-- 다른 학습자의 한도는 따로
select pg_temp.login('00000000-0000-0000-0000-0000000002a2');
select pg_temp.assert(public.rag_remaining() = 20, '다른 사람 한도는 따로');

-- 표는 직접 읽거나 고칠 수 없다
do $$ begin
  perform count(*) from public.rag_usage;
  raise exception 'RAG 한도 테스트 실패: 학습자가 사용 기록을 직접 읽으면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  delete from public.rag_usage;
  raise exception 'RAG 한도 테스트 실패: 학습자가 사용 기록을 지우면 안 된다';
exception when insufficient_privilege then null; end $$;
-- 캐시는 학습자가 직접 쓰거나 부를 수 없다 (남이 볼 답변을 지어 넣지 못하게)
do $$ begin
  perform public.rag_cache_put(auth.uid(), '질문', null, '지어낸 답', '[{"text":"지어낸 답","citations":[]}]');
  raise exception 'RAG 한도 테스트 실패: 학습자가 캐시에 쓰면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.rag_cache_get('질문', null);
  raise exception 'RAG 한도 테스트 실패: 학습자가 캐시를 직접 읽으면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.rag_cache (question_hash, event_id, answer) values ('x', null, '지어낸 답');
  raise exception 'RAG 한도 테스트 실패: 학습자가 캐시 표에 쓰면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- 비로그인: 한도 함수도 못 부른다
set local role anon;
select pg_temp.login('');
do $$ begin
  perform public.rag_use();
  raise exception 'RAG 한도 테스트 실패: 익명이 한도를 쓰면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- 날짜가 바뀌면 다시 20회, 7일 지난 행은 지운다 (서울 날짜 기준)
update public.rag_usage set day = day - 8 where user_id = '00000000-0000-0000-0000-0000000002a1';
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000002a1');
select pg_temp.assert(public.rag_remaining() = 20, '새 날은 20회');
select pg_temp.assert((select remaining = 19 from public.rag_use()), '새 날 1회');
reset role;
select pg_temp.assert((select count(*) from public.rag_usage where user_id = '00000000-0000-0000-0000-0000000002a1') = 1, '7일 지난 행 삭제');
select pg_temp.assert((select day from public.rag_usage where user_id = '00000000-0000-0000-0000-0000000002a1')
  = (now() at time zone 'Asia/Seoul')::date, '날짜는 서울 기준');

-- 답변 캐시: 서버(service_role) ---------------------------------------------
set local role service_role;
select pg_temp.assert(public.rag_cache_put('00000000-0000-0000-0000-0000000002a1', '펌프는  왜 멈췄나요?', null,
  '펌프를 정지했습니다.', '[{"text":"펌프를 정지했습니다.","citations":[{"n":1,"eventId":"40000000-0000-0000-0000-0000000000e1","eventFolder":"2025-09-19_월성2호기","eventLabel":"2025.09.19 · 월성2호기","documentKind":"investigation","page":7}]}]'),
  '학습자 답변은 저장한다 (사건 없이)');
select pg_temp.assert(public.rag_cache_get('펌프는 왜 멈췄나요?') -> 0 -> 'citations' -> 0 ->> 'eventFolder' = '2025-09-19_월성2호기',
  '인용의 사건(폴더명)도 그대로 저장한다');
select pg_temp.assert(public.rag_cache_get('펌프는 왜 멈췄나요?') ->> 0 is not null, '공백이 달라도 같은 질문');
select pg_temp.assert(public.rag_cache_get('펌프는 왜 멈췄나요?', null) -> 0 ->> 'text' = '펌프를 정지했습니다.', '사건 없는 질문도 캐시');
select pg_temp.assert(not public.rag_cache_put('00000000-0000-0000-0000-0000000002a2', '펌프는 왜 멈췄나요?', null,
  '다른 답', '[{"text":"다른 답","citations":[]}]'), '같은 키는 덮어쓰지 않는다');
select pg_temp.assert(public.rag_cache_get('펌프는 왜 멈췄나요?') -> 0 ->> 'text' = '펌프를 정지했습니다.', '덮어쓰지 않은 답이 그대로 있다');
reset role;

-- 017 전에 저장된 답(인용에 사건이 없음): 새 답으로 바뀐다
insert into public.rag_cache (question_hash, event_id, answer, citations) values
  (public.rag_question_hash('예전 답 질문'), null, '예전 답', '[{"text":"예전 답.","citations":[{"n":1,"documentKind":"investigation","page":7}]}]');
set local role service_role;
select pg_temp.assert(public.rag_cache_put('00000000-0000-0000-0000-0000000002a1', '예전 답 질문', null,
  '새 답', '[{"text":"새 답.","citations":[{"n":1,"eventId":"40000000-0000-0000-0000-0000000000e1","eventFolder":"2025-09-19_월성2호기","eventLabel":"2025.09.19 · 월성2호기","documentKind":"investigation","page":7}]}]'),
  '사건 없는 예전 답은 새 답으로 바꾼다');
select pg_temp.assert(public.rag_cache_get('예전 답 질문') -> 0 ->> 'text' = '새 답.', '바뀐 답을 읽는다');
select pg_temp.assert(not public.rag_cache_put('00000000-0000-0000-0000-0000000002a1', '예전 답 질문', null,
  '또 다른 답', '[{"text":"또 다른 답.","citations":[]}]'), '사건이 있는 답은 다시 덮어쓰지 않는다');

-- 사건별 키
select pg_temp.assert(public.rag_cache_put('00000000-0000-0000-0000-0000000002a1', '펌프는 왜 멈췄나요?',
  (select id from public.events where opis_event_seqn = 1029), '사건 답', '[{"text":"사건 답","citations":[]}]'),
  '같은 질문이라도 사건이 다르면 따로 저장');
select pg_temp.assert(public.rag_cache_get('펌프는 왜 멈췄나요?', (select id from public.events where opis_event_seqn = 1029)) -> 0 ->> 'text' = '사건 답', '사건별로 읽는다');
select pg_temp.assert(public.rag_cache_get('다른 질문', null) is null, '없으면 null');

-- 검수자 답변(게시 전 근거가 섞일 수 있음)과 빈 답변은 저장하지 않는다
select pg_temp.assert(not public.rag_cache_put('00000000-0000-0000-0000-0000000002b1', '초안 사건 질문', null,
  '초안 답', '[{"text":"초안 답","citations":[]}]'), '검수자 답변은 저장하지 않는다');
select pg_temp.assert(public.rag_cache_get('초안 사건 질문', null) is null, '검수자 답변은 캐시에 없다');
select pg_temp.assert(not public.rag_cache_put('00000000-0000-0000-0000-0000000002a1', '빈 답', null, ' ', '[]'), '빈 답변은 저장하지 않는다');
reset role;

-- 게시 취소되면 캐시를 비운다
update public.events set status = 'review' where opis_event_seqn = 1029;
select pg_temp.assert((select count(*) from public.rag_cache) = 0, '게시 취소 시 캐시 비움');

rollback;
\o
\echo 'RAG 한도 테스트 통과'
