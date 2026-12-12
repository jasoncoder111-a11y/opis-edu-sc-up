-- OPIS-EDU 스키마 4/5: AI 프로필·출처·검수루프·검수·신고 (04_TRD 2-2, 4, 6-1절)

create table public.ai_profiles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  provider_type text not null check (provider_type in ('external', 'internal')),
  base_url text not null,
  model text not null,
  purpose text[] not null check (purpose <@ array['generate', 'evaluate', 'rag', 'embedding', 'vision']),
  priority int not null default 100,
  vault_secret_id uuid,          -- API 키는 Supabase Vault에만 저장
  daily_limit int,
  enabled boolean not null default true
);

create table public.ai_call_logs (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.ai_profiles (id) on delete set null,
  purpose text,
  status text,
  latency_ms int,
  tokens_in int,
  tokens_out int,
  error text,
  created_at timestamptz not null default now()
);

create table public.rag_cache (
  question_hash text not null,
  event_id uuid references public.events (id) on delete cascade,
  answer text not null,
  citations jsonb not null default '[]',
  created_at timestamptz not null default now(),
  primary key (question_hash, event_id)
);

create table public.ai_provenance (
  id uuid primary key default gen_random_uuid(),
  target_type text not null,
  target_id uuid not null,
  model text,
  profile_id uuid references public.ai_profiles (id) on delete set null,
  purpose text,
  source_refs jsonb not null default '[]',  -- [{document_id, page, chunk_id}]
  prompt_version text,
  generated_at timestamptz not null default now(),
  qa_iterations int not null default 0,
  qa_scores jsonb,
  review_status text,
  reviewed_by_role text
);
create index ai_provenance_target_idx on public.ai_provenance (target_type, target_id);

create table public.qa_runs (
  id uuid primary key default gen_random_uuid(),
  target_type text not null,
  target_id uuid not null,
  iteration int not null,
  generator_profile uuid references public.ai_profiles (id) on delete set null,
  evaluator_profile uuid references public.ai_profiles (id) on delete set null,
  scores jsonb,
  feedback text,
  passed boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  target_type text not null,
  target_id uuid not null,
  reviewer_id uuid not null references auth.users (id) on delete cascade,
  decision text not null check (decision in ('approve', 'request_changes')),
  reason_code text,
  comment text,
  created_at timestamptz not null default now()
);
create index reviews_target_idx on public.reviews (target_type, target_id);

create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  target_type text not null,
  target_id uuid not null,
  reason text,
  created_at timestamptz not null default now()
);
