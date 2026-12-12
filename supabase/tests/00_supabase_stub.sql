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
-- Supabase 기본 권한과 같게: public 스키마 객체를 역할에 부여 (RLS가 실제 제한)
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
