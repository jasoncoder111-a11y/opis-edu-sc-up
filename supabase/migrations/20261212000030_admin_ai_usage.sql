-- AI 호출 로그·한도 대시보드 (T6.5, PRD F-AI-05 "호출 한도·오류 로그 확인", 04_TRD 8절 "호출 로그: 성공률, 지연, 토큰, 오류 (관리자 대시보드)")
-- rag_usage(015)·rag_cache(004·015)는 정책이 없어 관리자도 직접 못 읽는다. 표 권한은 그대로 두고, 관리자만 부를 수 있는
-- security definer 함수 하나로 "모아 센 값"만 돌려준다. 사용자 id·이메일·질문·답변은 내보내지 않는다.
-- ai_call_logs는 관리자 읽기 정책(005)이 이미 있지만, 화면이 행을 통째로 내려받지 않도록 같은 함수에서 날짜·용도별로 센다.
-- 날짜는 서울 기준, 최근 7일(오늘 포함). rag_usage 보존 기간(7일)과 같다.
-- 번호 030: 026~029는 다른 초안 PR이 쓰고 있다. 운영 적용은 026~029 다음에 한다(migrate.sh가 순서 어긋남을 멈춘다).

create function public.admin_ai_usage()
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
    -- 답변 캐시: 저장된 답 수, 최근 7일에 새로 저장된 답 수 (꺼내 쓴 횟수는 기록하지 않는다)
    'cache_entries', (select count(*) from public.rag_cache)::int,
    'cache_new_7d', (select count(*) from public.rag_cache c where (c.created_at at time zone 'Asia/Seoul')::date >= since)::int,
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

-- 로그인 사용자만 (관리자 여부는 함수 안에서 검사). 비로그인 호출 불가
revoke execute on function public.admin_ai_usage() from public, anon;
grant execute on function public.admin_ai_usage() to authenticated;
