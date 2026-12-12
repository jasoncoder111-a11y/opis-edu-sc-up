-- OPIS-EDU 스키마 2/5: 구조화 콘텐츠·시뮬레이션 (04_TRD 4절, 6-1절 공통 컬럼)
-- 공통 컬럼: status(draft/review/published), qa_status(pending/passed/needs_attention), qa_iterations

create table public.figures (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  document_id uuid references public.documents (id) on delete set null,
  page int,
  figure_no text,
  caption text,
  storage_path text,
  equipment_tags text[] not null default '{}',
  ai_description text,
  status text not null default 'draft' check (status in ('draft', 'review', 'published')),
  qa_status text not null default 'pending' check (qa_status in ('pending', 'passed', 'needs_attention')),
  qa_iterations int not null default 0
);

create table public.timeline_items (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  seq int not null,
  occurred_at timestamptz,
  actor text,
  description text not null,
  is_decision_point boolean not null default false,
  source_page int,
  status text not null default 'draft' check (status in ('draft', 'review', 'published')),
  qa_status text not null default 'pending' check (qa_status in ('pending', 'passed', 'needs_attention')),
  qa_iterations int not null default 0
);

create table public.causes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  level text not null check (level in ('direct', 'contributing', 'root')),
  description text not null,
  analyst text not null check (analyst in ('operator', 'kins')),
  cause_tags text[] not null default '{}',
  source_page int,
  status text not null default 'draft' check (status in ('draft', 'review', 'published')),
  qa_status text not null default 'pending' check (qa_status in ('pending', 'passed', 'needs_attention')),
  qa_iterations int not null default 0
);

create table public.actions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  term text not null check (term in ('short', 'long')),
  description text not null,
  due_text text,
  status text not null default 'draft' check (status in ('draft', 'review', 'published')),
  qa_status text not null default 'pending' check (qa_status in ('pending', 'passed', 'needs_attention')),
  qa_iterations int not null default 0
);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  text text not null,
  cause_tags text[] not null default '{}',
  job_modes text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'review', 'published')),
  qa_status text not null default 'pending' check (qa_status in ('pending', 'passed', 'needs_attention')),
  qa_iterations int not null default 0
);

create table public.scenarios (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  job_mode text not null check (job_mode in ('operator', 'maintenance', 'other')),
  title text not null,
  summary text,
  difficulty int not null default 1 check (difficulty between 1 and 5),
  version int not null default 1,
  status text not null default 'draft' check (status in ('draft', 'review', 'published')),
  qa_status text not null default 'pending' check (qa_status in ('pending', 'passed', 'needs_attention')),
  qa_iterations int not null default 0
);

create table public.scenes (
  id uuid primary key default gen_random_uuid(),
  scenario_id uuid not null references public.scenarios (id) on delete cascade,
  seq int not null,
  clock_label text,
  narrative text not null,
  question text not null default '다음 행동은?',
  visible_info jsonb not null default '[]',
  figure_ids uuid[] not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'review', 'published')),
  qa_status text not null default 'pending' check (qa_status in ('pending', 'passed', 'needs_attention')),
  qa_iterations int not null default 0,
  unique (scenario_id, seq)
);

create table public.choices (
  id uuid primary key default gen_random_uuid(),
  scene_id uuid not null references public.scenes (id) on delete cascade,
  label text not null,
  is_best boolean not null default false,
  outcome_text text,
  why_plausible text,
  missed_cues text,
  correct_action text,
  citations jsonb not null default '[]',   -- [{document_id, page}]
  status text not null default 'draft' check (status in ('draft', 'review', 'published')),
  qa_status text not null default 'pending' check (qa_status in ('pending', 'passed', 'needs_attention')),
  qa_iterations int not null default 0
);
create index choices_scene_idx on public.choices (scene_id);
