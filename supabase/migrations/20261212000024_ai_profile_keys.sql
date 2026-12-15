-- AI 프로필 키를 Supabase Vault에 (T6.4, 03_PRD F-AI-01·03, 04_TRD 5절·8절)
-- ai_profiles 표(004)·관리자 RLS(005)는 그대로 쓴다. 이 마이그레이션은 키 저장 경로만 더한다.
--   * 키 값은 Vault(vault.secrets, 암호화)에만 두고, 표에는 vault_secret_id(비밀 id)만 둔다.
--   * 키 넣기·바꾸기: set_ai_profile_key(프로필, 키) — 관리자만, 돌려주는 값 없음.
--   * 키 읽기: ai_profile_key(프로필) — service_role만 (서버 라우트 /api/ai/test가 서버 전용 키로 부른다).
--     로그인 사용자(관리자 포함)·비로그인은 실행 권한이 없다 → 키가 브라우저로 나가는 길이 없다.
--   * vault_secret_id 열은 로그인 사용자가 직접 쓰지 못한다(열 권한). 다른 Vault 비밀 id를 끼워 넣어
--     연결 테스트로 그 비밀을 임의 주소에 보내는 것을 막는다.
--   * 프로필을 지우면 그 키도 Vault에서 지운다.

-- 운영 Supabase에는 supabase_vault 확장이 기본으로 있다. 없는 DB(로컬 시험 대역)에서는 건너뛴다.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'supabase_vault') then
    create extension if not exists supabase_vault;
  end if;
end $$;

-- vault_secret_id는 아래 함수만 쓴다 (009가 준 표 전체 insert·update 권한을 열 단위로 좁힌다)
revoke insert, update on public.ai_profiles from authenticated;
grant insert (name, provider_type, base_url, model, purpose, priority, daily_limit, enabled)
  on public.ai_profiles to authenticated;
grant update (name, provider_type, base_url, model, purpose, priority, daily_limit, enabled)
  on public.ai_profiles to authenticated;

-- 키 넣기·바꾸기 (관리자만). 키는 돌려주지 않는다.
create function public.set_ai_profile_key(p_profile_id uuid, p_key text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_secret uuid;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if p_key is null or btrim(p_key) = '' or length(p_key) > 500 or p_key ~ '\s' then
    raise exception 'invalid key' using errcode = '22023';
  end if;

  select vault_secret_id into v_secret from public.ai_profiles where id = p_profile_id for update;
  if not found then
    raise exception 'no such profile' using errcode = 'P0002';
  end if;

  if v_secret is not null and exists (select 1 from vault.decrypted_secrets where id = v_secret) then
    perform vault.update_secret(v_secret, p_key);
  else
    v_secret := vault.create_secret(p_key, 'ai_profile:' || p_profile_id::text, 'OPIS-EDU AI 프로필 API 키');
    update public.ai_profiles set vault_secret_id = v_secret where id = p_profile_id;
  end if;
end $$;

revoke execute on function public.set_ai_profile_key(uuid, text) from public, anon;
grant execute on function public.set_ai_profile_key(uuid, text) to authenticated, service_role;

-- 키 읽기 (service_role만: 서버 라우트에서 연결 테스트·AI 호출용). 키가 없으면 null.
create function public.ai_profile_key(p_profile_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select s.decrypted_secret
  from public.ai_profiles p
  join vault.decrypted_secrets s on s.id = p.vault_secret_id
  where p.id = p_profile_id
$$;

revoke execute on function public.ai_profile_key(uuid) from public, anon, authenticated;
grant execute on function public.ai_profile_key(uuid) to service_role;

-- 프로필을 지우면 키도 지운다
create function public.ai_profiles_drop_secret()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.vault_secret_id is not null then
    begin
      delete from vault.secrets where id = old.vault_secret_id;
    exception when insufficient_privilege then
      -- Vault 권한 정책이 바뀌어 못 지우면 프로필 삭제는 막지 않는다 (비밀은 대시보드에서 정리)
      raise warning 'ai_profiles: vault secret % not deleted', old.vault_secret_id;
    end;
  end if;
  return old;
end $$;

revoke execute on function public.ai_profiles_drop_secret() from public, anon, authenticated;

create trigger ai_profiles_drop_secret
  after delete on public.ai_profiles
  for each row execute function public.ai_profiles_drop_secret();
