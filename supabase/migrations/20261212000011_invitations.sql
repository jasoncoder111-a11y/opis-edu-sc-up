-- 관리자 초대 + 허용 메일 도메인 가입 제한 (T1.7, 03_PRD F-USR-01·11절 결정 1, 04_TRD 5절)
-- 새 계정(auth.users 행)은 초대받은 메일이거나 허용 도메인 메일일 때만 만들어진다.
-- 이미 있는 계정은 영향이 없다 (INSERT 때만 검사).
-- 허용 도메인 표는 비워 둔다. 어떤 도메인을 열지는 담당자(KO)가 정한다.

create table public.invitations (
  email text primary key check (email = lower(email) and email like '_%@_%'),
  role text not null default 'learner' check (role in ('learner', 'reviewer', 'admin')),
  invited_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);
-- 외래키 색인 (성능 점검 권고)
create index invitations_invited_by_idx on public.invitations (invited_by);

create table public.allowed_email_domains (
  domain text primary key check (domain = lower(domain) and domain like '_%._%'),
  created_at timestamptz not null default now()
);

-- RLS: 관리자만 읽고 쓴다 (동작별 정책 1개씩) -----------------------
alter table public.invitations enable row level security;
alter table public.allowed_email_domains enable row level security;

create policy invitations_admin_select on public.invitations for select to authenticated
  using ((select public.is_admin()));
create policy invitations_admin_insert on public.invitations for insert to authenticated
  with check ((select public.is_admin()));
create policy invitations_admin_update on public.invitations for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy invitations_admin_delete on public.invitations for delete to authenticated
  using ((select public.is_admin()));

create policy allowed_email_domains_admin_select on public.allowed_email_domains for select to authenticated
  using ((select public.is_admin()));
create policy allowed_email_domains_admin_insert on public.allowed_email_domains for insert to authenticated
  with check ((select public.is_admin()));
create policy allowed_email_domains_admin_update on public.allowed_email_domains for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy allowed_email_domains_admin_delete on public.allowed_email_domains for delete to authenticated
  using ((select public.is_admin()));

-- 권한: 로그인 사용자에게만 명시적으로 (행은 RLS가 제한). 비로그인은 없음.
revoke all on public.invitations from public, anon;
revoke all on public.allowed_email_domains from public, anon;
grant select, insert, update, delete on public.invitations to authenticated;
grant select, insert, update, delete on public.allowed_email_domains to authenticated;

-- 가입 검사: auth.users INSERT 직전 --------------------------------
-- 초대 목록에도 허용 도메인에도 없으면 계정을 만들지 않는다.
-- 오류 문구는 일반적으로 둔다 (어떤 메일이 초대됐는지 드러내지 않음).
create or replace function public.check_signup_allowed() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(new.email, '')));
  v_domain text := substring(v_email from '@([^@]+)$');
begin
  if v_email <> '' and (
    exists (select 1 from public.invitations i where i.email = v_email)
    or (v_domain is not null
        and exists (select 1 from public.allowed_email_domains d where d.domain = v_domain))
  ) then
    return new;
  end if;
  raise exception 'signup not allowed';
end $$;

revoke execute on function public.check_signup_allowed() from public, anon, authenticated;

create trigger before_auth_user_created
  before insert on auth.users
  for each row execute function public.check_signup_allowed();

-- 가입 시 profiles 1행 생성: 초대받은 역할을 주고 초대를 수락 처리한다 (초대가 없으면 learner)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_role text;
begin
  update public.invitations
     set accepted_at = coalesce(accepted_at, now())
   where email = lower(trim(coalesce(new.email, '')))
  returning role into v_role;

  insert into public.profiles (id, display_name, role)
  values (new.id, split_part(coalesce(new.email, ''), '@', 1), coalesce(v_role, 'learner'))
  on conflict (id) do nothing;
  return new;
end $$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
