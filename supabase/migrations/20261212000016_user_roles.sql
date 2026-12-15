-- 가입한 사용자의 역할 변경 (T6.6, 05_UXUI 5.9 "사용자: 초대, 역할 변경", 04_TRD 10절 /admin/users)
-- 역할(profiles.role)은 열 권한으로 막혀 있다(학습자는 display_name·job_mode·league_opt_in만 고친다, 009·013).
-- 그 제한은 그대로 두고, 관리자만 부를 수 있는 security definer 함수 하나로만 바꾼다.
-- 마지막 관리자는 관리자가 아닌 역할로 바꿀 수 없다 (관리 화면에 아무도 못 들어오는 잠김 방지).
-- 별도 변경 기록 표는 두지 않는다 (문서에 요구 없음).

create function public.set_user_role(p_user_id uuid, p_role text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_current text;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('learner', 'reviewer', 'admin') then
    raise exception 'invalid role' using errcode = '22023';
  end if;

  -- 관리자 행을 잠가 두 관리자가 동시에 서로를 내리는 경우에도 한 명은 남게 한다
  perform 1 from public.profiles where role = 'admin' for update;

  select role into v_current from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'no such user' using errcode = 'P0002';
  end if;

  if v_current = 'admin' and p_role <> 'admin'
     and (select count(*) from public.profiles where role = 'admin') <= 1 then
    raise exception 'last admin' using errcode = '55000';
  end if;

  update public.profiles set role = p_role where id = p_user_id;
end $$;

-- 함수 권한: 로그인 사용자만 (관리자 여부는 함수 안에서 검사). 비로그인 호출 불가
revoke execute on function public.set_user_role(uuid, text) from public, anon;
grant execute on function public.set_user_role(uuid, text) to authenticated, service_role;
