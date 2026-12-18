-- AI 호출 기록·캐시 적중 집계 (T6.5, 04_TRD 4절 ai_call_logs·8절 "호출 로그: 성공률, 지연, 토큰, 오류")
-- 030의 대시보드는 ai_call_logs를 읽지만 쓰는 코드가 없었고, 캐시 적중은 기록하지 않아 적중률을 볼 수 없었다.
-- 1) log_ai_calls(p_rows): RAG 라우트가 응답을 보낸 뒤 그 요청의 모델 호출(임베딩·답변)을 한 번에 적는다.
--    service_role만 부른다(서버 라우트가 서버 전용 키로). 학습자 세션에 열면 누구나 기록을 지어 넣을 수 있다.
--    받는 열은 용도·상태·지연·토큰 수·오류 코드뿐(정해진 값만). 질문·답변·사용자 id·이메일·키는 받을 칸이 없다.
--    profile_id는 비운다: RAG 모델은 아직 DB 프로필이 아니라 환경변수로 정한다(8절 라우팅 후속).
-- 2) rag_cache_stats(서울 날짜 1행: 적중·빗나감 수): 캐시를 찾을 때마다 센다. 질문·사용자·사건 없이 날짜별 합만 둔다.
--    rag_cache_count(p_hits, p_misses)로만 쓴다(service_role만). 표는 정책 없음 + 권한 회수. 7일 지난 행은 지운다(rag_usage와 같음).
-- 3) admin_ai_usage()(030)에 cache_days(최근 7일 날짜별 적중·빗나감)를 더한다. 나머지는 030과 같다.
-- 번호 034: 031~033은 다른 작업(T5.6·T5.7·T6.7)이 쓰고 있다. 운영 적용은 030 다음, 담당자 확인 후.

-- 1) 호출 기록 ---------------------------------------------------------
create function public.log_ai_calls(p_rows jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r jsonb;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 10 then
    raise exception 'rows must be an array of 1..10' using errcode = '22023';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(r) <> 'object'
       or not (r ?& array['purpose', 'status'])
       or exists (select 1 from jsonb_object_keys(r) k where k not in ('purpose', 'status', 'latency_ms', 'tokens_in', 'tokens_out', 'error'))
       or (r->>'purpose') not in ('rag', 'embedding')
       or (r->>'status') not in ('ok', 'error')
       or ((r->>'status') = 'ok') <> (r->>'error' is null)
       or coalesce(r->>'error', 'rate_limit') not in ('rate_limit', 'timeout', 'bad_output', 'unavailable', 'bad_citation')
       or coalesce(jsonb_typeof(r->'latency_ms'), 'null') not in ('number', 'null')
       or coalesce(jsonb_typeof(r->'tokens_in'), 'null') not in ('number', 'null')
       or coalesce(jsonb_typeof(r->'tokens_out'), 'null') not in ('number', 'null')
       or (r->>'latency_ms')::numeric not between 0 and 600000
       or (r->>'tokens_in')::numeric not between 0 and 2147483647
       or (r->>'tokens_out')::numeric not between 0 and 2147483647 then
      raise exception 'bad ai call row' using errcode = '22023';
    end if;
  end loop;
  insert into public.ai_call_logs (profile_id, purpose, status, latency_ms, tokens_in, tokens_out, error)
  select null, e->>'purpose', e->>'status', (e->>'latency_ms')::numeric::int, (e->>'tokens_in')::numeric::int,
         (e->>'tokens_out')::numeric::int, e->>'error'
  from jsonb_array_elements(p_rows) e;
end $$;

revoke execute on function public.log_ai_calls(jsonb) from public, anon, authenticated;
grant execute on function public.log_ai_calls(jsonb) to service_role;

-- 2) 캐시 적중 수 -------------------------------------------------------
create table public.rag_cache_stats (
  day date primary key,
  hits int not null default 0 check (hits >= 0),
  misses int not null default 0 check (misses >= 0),
  updated_at timestamptz not null default now()
);
alter table public.rag_cache_stats enable row level security;
-- 정책 없음 + 권한 회수: 함수로만 쓰고 읽는다
revoke all on public.rag_cache_stats from public, anon, authenticated;

create function public.rag_cache_count(p_hits int, p_misses int)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  -- 한 요청은 캐시를 한 번 찾는다. 여유를 두고 요청 하나에 10까지
  if p_hits is null or p_misses is null or p_hits not between 0 and 10 or p_misses not between 0 and 10 then
    raise exception 'bad cache counts' using errcode = '22023';
  end if;
  if p_hits = 0 and p_misses = 0 then
    return;
  end if;
  insert into public.rag_cache_stats as s (day, hits, misses) values (today, p_hits, p_misses)
  on conflict (day) do update set hits = s.hits + excluded.hits, misses = s.misses + excluded.misses, updated_at = now();
  delete from public.rag_cache_stats where day < today - 7;
end $$;

revoke execute on function public.rag_cache_count(int, int) from public, anon, authenticated;
grant execute on function public.rag_cache_count(int, int) to service_role;

-- 3) 대시보드 집계에 캐시 적중을 더한다 (030 + cache_days) ----------------
create or replace function public.admin_ai_usage()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  since date := today - 6;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'today', today,
    -- RAG 일일 한도: 날짜별 호출 수(한도를 쓴 호출 = 캐시가 아닌 호출)·쓴 사람 수·한도(20회)를 다 쓴 사람 수
    'rag_days', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'calls', d.calls, 'users', d.users, 'at_limit', d.at_limit) order by d.day)
      from (
        select u.day, sum(u.count)::int as calls, count(*)::int as users, (count(*) filter (where u.count >= 20))::int as at_limit
        from public.rag_usage u
        where u.day between since and today and u.count > 0
        group by u.day
      ) d), '[]'::jsonb),
    -- 오늘 사람별 사용 횟수(누구인지 없이 횟수만, 많은 순). 화면이 구간으로 묶는다
    'rag_today_counts', coalesce((
      select jsonb_agg(u.count order by u.count desc)
      from public.rag_usage u
      where u.day = today and u.count > 0), '[]'::jsonb),
    -- 답변 캐시: 저장된 답 수, 최근 7일에 새로 저장된 답 수
    'cache_entries', (select count(*) from public.rag_cache)::int,
    'cache_new_7d', (select count(*) from public.rag_cache c where (c.created_at at time zone 'Asia/Seoul')::date >= since)::int,
    -- 캐시 적중(034): 날짜별 적중·빗나감 수 (캐시를 찾은 요청만. 서버 키가 없어 캐시 없이 답한 요청은 세지 않는다)
    'cache_days', coalesce((
      select jsonb_agg(jsonb_build_object('day', s.day, 'hits', s.hits, 'misses', s.misses) order by s.day)
      from public.rag_cache_stats s
      where s.day between since and today), '[]'::jsonb),
    -- AI 호출 기록: 날짜·용도별 호출 수·오류 수(error가 있는 행)·지연 합과 지연이 적힌 행 수(평균은 화면이 계산)·토큰 합
    'call_days', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', d.day, 'purpose', d.purpose, 'calls', d.calls, 'errors', d.errors,
        'latency_ms_sum', d.latency_ms_sum, 'latency_n', d.latency_n, 'tokens_in', d.tokens_in, 'tokens_out', d.tokens_out) order by d.day, d.purpose)
      from (
        select (l.created_at at time zone 'Asia/Seoul')::date as day,
               coalesce(l.purpose, '') as purpose,
               count(*)::int as calls,
               (count(*) filter (where l.error is not null and btrim(l.error) <> ''))::int as errors,
               coalesce(sum(l.latency_ms), 0)::bigint as latency_ms_sum,
               count(l.latency_ms)::int as latency_n,
               coalesce(sum(l.tokens_in), 0)::bigint as tokens_in,
               coalesce(sum(l.tokens_out), 0)::bigint as tokens_out
        from public.ai_call_logs l
        where (l.created_at at time zone 'Asia/Seoul')::date between since and today
        group by 1, 2
      ) d), '[]'::jsonb),
    -- 최근 오류 10건 (오류 글은 200자까지)
    'recent_errors', coalesce((
      select jsonb_agg(jsonb_build_object('at', e.created_at, 'purpose', e.purpose, 'status', e.status, 'error', e.error) order by e.created_at desc)
      from (
        select l.created_at, l.purpose, l.status, left(l.error, 200) as error
        from public.ai_call_logs l
        where l.error is not null and btrim(l.error) <> ''
          and (l.created_at at time zone 'Asia/Seoul')::date between since and today
        order by l.created_at desc
        limit 10
      ) e), '[]'::jsonb)
  );
end $$;

-- 권한은 030과 같다 (create or replace는 권한을 그대로 둔다). 다시 적어 둔다
revoke execute on function public.admin_ai_usage() from public, anon;
grant execute on function public.admin_ai_usage() to authenticated;
