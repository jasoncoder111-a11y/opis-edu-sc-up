-- 로컬 검증용 Supabase 최소 대역 (운영 DB에는 적용하지 않음)
-- auth 스키마·역할·auth.uid()를 흉내 내어 마이그레이션과 RLS를 일반 Postgres에서 시험한다.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
-- Supabase처럼 확장 기능은 extensions 스키마에 둔다
create schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
-- 운영 프로젝트와 같게: public 스키마 사용만 허용하고 테이블 기본 권한은 주지 않는다.
-- (테이블 권한은 마이그레이션에서 명시적으로 부여)
grant usage on schema public to anon, authenticated, service_role;
-- Storage 최소 대역: 버킷·객체 표만 (RLS 정책 시험용)
create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (
  id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id), name text, owner uuid
);
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
grant select on storage.buckets to anon, authenticated, service_role;
-- Vault 최소 대역 (AI 프로필 키, 마이그레이션 024): 운영은 supabase_vault 확장(암호화). 여기서는 평문 표로 흉내만 낸다.
-- 운영과 같게 anon·authenticated에는 스키마 사용 권한을 주지 않는다.
create schema vault;
create table vault.secrets (
  id uuid primary key default gen_random_uuid(), name text unique, description text not null default '',
  secret text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create view vault.decrypted_secrets as
  select id, name, description, secret, secret as decrypted_secret, created_at, updated_at from vault.secrets;
create function vault.create_secret(new_secret text, new_name text default null, new_description text default '', new_key_id uuid default null)
returns uuid language sql as
$$ insert into vault.secrets (secret, name, description) values (new_secret, new_name, coalesce(new_description, '')) returning id $$;
create function vault.update_secret(secret_id uuid, new_secret text default null, new_name text default null,
  new_description text default null, new_key_id uuid default null)
returns void language sql as
$$ update vault.secrets set secret = coalesce(new_secret, secret), name = coalesce(new_name, name),
     description = coalesce(new_description, description), updated_at = now() where id = secret_id $$;
revoke all on schema vault from public;
revoke execute on all functions in schema vault from public;
