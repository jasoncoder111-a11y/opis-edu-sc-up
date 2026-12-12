-- OPIS-EDU 핵심 스키마 1/5: 확장·공통 함수·사용자·사건 원천 (04_TRD 4절)
create schema if not exists extensions;
create extension if not exists vector with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- 사용자 ------------------------------------------------------------
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  plant text
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  job_mode text check (job_mode in ('operator', 'maintenance', 'other')),
  team_id uuid references public.teams (id) on delete set null,
  role text not null default 'learner' check (role in ('learner', 'reviewer', 'admin')),
  created_at timestamptz not null default now()
);

-- 역할 조회 (RLS에서 사용). security definer로 profiles RLS 재귀를 피한다.
create or replace function public.app_role() returns text
language sql stable security definer set search_path = ''
as $$ select coalesce((select p.role from public.profiles p where p.id = auth.uid()), 'anon') $$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = ''
as $$ select public.app_role() in ('reviewer', 'admin') $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select public.app_role() = 'admin' $$;

-- 가입 시 profiles 1행 생성 (허용 도메인 검사는 T1.7에서 추가)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, split_part(coalesce(new.email, ''), '@', 1))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 사건 원천 ----------------------------------------------------------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  opis_event_seqn int unique,
  source_folder text unique,              -- data/reports/<연도>/<폴더> (YYYY-MM-DD_호기)
  event_date date not null,
  event_time time,
  unit text not null,
  reactor_type text,
  title text not null,
  ines_grade int not null default 0,
  safety_culture_upgrade boolean not null default false,
  report_no text,
  agenda_no text,
  report_basis text,
  status text not null default 'draft' check (status in ('draft', 'review', 'published')),
  created_at timestamptz not null default now()
);
create index events_date_idx on public.events (event_date desc);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  kind text not null check (kind in ('investigation', 'grade')),
  storage_path text not null,
  page_count int,
  sha256 text,
  unique (event_id, kind)
);

create table public.chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  page int not null,
  section text,
  content text not null,
  embedding extensions.vector(1024),
  embedding_model text,
  tsv tsvector generated always as (to_tsvector('simple', content)) stored
);
create index chunks_document_idx on public.chunks (document_id, page);
create index chunks_embedding_idx on public.chunks using hnsw (embedding extensions.vector_cosine_ops);
create index chunks_content_trgm_idx on public.chunks using gin (content extensions.gin_trgm_ops);
create index chunks_tsv_idx on public.chunks using gin (tsv);
