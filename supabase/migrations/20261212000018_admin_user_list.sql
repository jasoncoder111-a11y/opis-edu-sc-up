-- 관리자용 가입 사용자 목록에 이메일 표시 (T6.6, 소유자 결정 12-15, 04_TRD 10절 /admin/users)
-- profiles에는 이메일이 없어 표시 이름만으로는 사용자를 구분하기 어렵다.
-- 이메일은 auth.users에만 있고 그 표는 API로 열지 않는다. 관리자만 부를 수 있는 security definer 함수 하나로
-- id·이메일·표시 이름·역할·가입일만 돌려준다 (auth.users의 다른 열은 내보내지 않는다). 016(set_user_role) 다음에 적용.

create function public.admin_list_users()
returns table (id uuid, email text, display_name text, role text, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return query
    select p.id, u.email::text, p.display_name, p.role, p.created_at
    from public.profiles p
    join auth.users u on u.id = p.id
    order by p.created_at desc, p.id;
end $$;

-- 함수 권한: 로그인 사용자만 (관리자 여부는 함수 안에서 검사). 비로그인 호출 불가
revoke execute on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;
