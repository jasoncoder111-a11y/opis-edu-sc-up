-- OPIS-EDU 스키마 6: Supabase 보안 점검(advisors) 반영
-- 1) 트리거 함수는 API(rpc)로 호출하지 못하게 한다
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 2) 역할 조회 함수: 비로그인 호출을 막는다 (RLS 정책 평가에는 authenticated 권한이 필요)
revoke execute on function public.app_role() from public, anon;
revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.app_role() to authenticated, service_role;
grant execute on function public.is_staff() to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, service_role;

-- 3) 동료 선택 비율: security definer 뷰 대신 장면 하나만 집계하는 함수로 바꾼다
--    (남의 응답 행은 보이지 않고, 게시된 장면의 선택지별 집계만 돌려준다)
drop view if exists public.scene_choice_stats;
create function public.scene_choice_stats(p_scene_id uuid)
returns table (choice_id uuid, picks int, pick_pct int)
language sql stable security definer set search_path = ''
as $$
  select
    c.id,
    count(a.id)::int,
    round(100.0 * count(a.id) / nullif(sum(count(a.id)) over (), 0))::int
  from public.choices c
  join public.scenes s on s.id = c.scene_id and s.status = 'published'
  left join public.answers a on a.choice_id = c.id
  where c.scene_id = p_scene_id and c.status = 'published'
  group by c.id
$$;
revoke execute on function public.scene_choice_stats(uuid) from public, anon;
grant execute on function public.scene_choice_stats(uuid) to authenticated, service_role;
