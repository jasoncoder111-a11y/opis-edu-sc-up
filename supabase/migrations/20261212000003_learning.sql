-- OPIS-EDU 스키마 3/5: 학습 기록·게이미피케이션·집계 뷰 (04_TRD 4절)

create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  scenario_id uuid not null references public.scenarios (id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  score int
);
create index attempts_user_idx on public.attempts (user_id);

create table public.answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  choice_id uuid not null references public.choices (id) on delete cascade,
  answered_at timestamptz not null default now()
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id uuid references public.events (id) on delete cascade,
  scene_id uuid references public.scenes (id) on delete set null,
  kind text not null check (kind in ('mistake', 'memo')),
  body text,
  created_at timestamptz not null default now()
);

create table public.collection (
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  card_rarity text not null check (card_rarity in ('common', 'rare')),
  acquired_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

create table public.badges (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  cause_tag text,
  rule jsonb not null default '{}'
);

create table public.user_badges (
  user_id uuid not null references auth.users (id) on delete cascade,
  badge_id uuid not null references public.badges (id) on delete cascade,
  earned_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);

create table public.xp_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  amount int not null,
  reason text not null,
  ref_id uuid,
  created_at timestamptz not null default now()
);
create index xp_ledger_user_idx on public.xp_ledger (user_id);

create table public.streaks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  current int not null default 0,
  best int not null default 0,
  last_active date,
  rest_tokens int not null default 0
);

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  starts_on date not null,
  ends_on date not null
);

create table public.season_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  season_id uuid not null references public.seasons (id) on delete cascade,
  progress int not null default 0,
  primary key (user_id, season_id)
);

create table public.recommendations (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users (id) on delete cascade,
  to_user uuid not null references auth.users (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  message text,
  created_at timestamptz not null default now()
);

-- 동료 선택 비율: 개인 식별 없이 집계만 노출 (게시된 장면만)
create view public.scene_choice_stats as
select
  c.scene_id,
  c.id as choice_id,
  count(a.id)::int as picks,
  round(100.0 * count(a.id) / nullif(sum(count(a.id)) over (partition by c.scene_id), 0))::int as pick_pct
from public.choices c
join public.scenes s on s.id = c.scene_id and s.status = 'published'
left join public.answers a on a.choice_id = c.id
group by c.scene_id, c.id;

-- 원인유형별 진척: 호출한 사용자 자신의 행만 (security_invoker로 RLS 적용)
create view public.user_mastery with (security_invoker = true) as
select
  col.user_id,
  tag as cause_tag,
  count(distinct col.event_id)::int as events_done
from public.collection col
join public.causes ca on ca.event_id = col.event_id
cross join lateral unnest(ca.cause_tags) as tag
group by col.user_id, tag;
