-- 팀 목표·팀 리그 (T5.6, 03_PRD F-GAM-05·F-GAM-09 팀 기여도)
-- 원칙(안전문화, 경쟁 아님): 협력형 주간 팀 목표가 먼저, 개인 순위는 본인이 켠 사람만(기본 꺼짐), 비난 없음, 최소 데이터.
--
-- 소속: 이미 있는 teams + profiles.team_id 를 쓴다. 소속은 관리자만 정한다 (set_member_team 또는 SQL).
--   지금까지 학습자가 team_id 를 직접 바꿀 수 있었다(열 권한). 그러면 아무 팀에나 들어가 이름을 볼 수 있으므로 회수한다.
--   (앱 코드는 team_id 를 쓰지 않는다.) 팀이 바뀌면 이름 공개 동의는 새 팀에 대한 동의가 아니므로 자동으로 끈다.
-- 원천: learner_progress 스냅샷을 저장할 때 트리거가 "이번 주에 늘어난 만큼"만 weekly_activity(사용자·주 1행)에 더한다.
--   - XP: 스냅샷 xp 증가분 (지금까지 본 최고값 xp_mark 위로 오른 만큼만 → 낡은 기기 기록이 덮었다 되돌아와도 두 번 안 셈)
--   - 시나리오: completedScenarios 에 새로 생긴 id (주 안에서 중복 없이)
--   - 3분 도전: 그날 카드를 모두 마친 날 (같은 날은 한 번)
--   시도·답·시각 같은 개별 학습 기록은 남기지 않는다. 8주가 지난 주 행은 지운다.
--   주 = 월~일, Asia/Seoul (앱 domain/gamification/team.ts 와 같다).
--   한계: 스냅샷은 클라이언트가 쓰므로 위조할 수 있다. 저장 1회당 증가 상한(XP 500, 시나리오 10)으로 사고 피해만 줄인다.
--         학습 기록을 서버가 쓰는 정규 표(attempts·xp_ledger)로 옮기면 원천을 바꾼다.
-- 읽기: 팀 합계(my_team_week)와 이름 공개한 팀원 목록(my_team_ranking)은 security definer 함수로만 본다.
--   남의 weekly_activity·profiles 행은 직접 읽을 수 없다. 관리자도 학습자와 같은 것만 본다(자기 팀).

-- 1) 열 추가 -----------------------------------------------------------
alter table public.profiles
  add column league_opt_in boolean not null default false;   -- "팀 순위에 내 이름 보이기" (기본 꺼짐)

alter table public.teams
  add column weekly_goal int check (weekly_goal between 1 and 1000);  -- 비우면 앱 기본값(팀원 수 기반)

-- 2) 주간 활동 합계 (사용자·주 1행) ---------------------------------------
create table public.weekly_activity (
  user_id uuid not null references auth.users (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  xp int not null default 0 check (xp >= 0),
  -- 이번 주에 처음 완료한 시나리오 id (주 안 중복 제거용, 본인만 읽음)
  scenario_ids text[] not null default '{}' check (cardinality(scenario_ids) <= 50),
  daily_days int not null default 0 check (daily_days between 0 and 7),
  last_daily_on date,
  -- 지금까지 본 스냅샷 xp 최고값 (이중 집계 방지)
  xp_mark numeric not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, week_start)
);
create index weekly_activity_week_idx on public.weekly_activity (week_start);

alter table public.weekly_activity enable row level security;
create policy weekly_activity_read_own on public.weekly_activity for select to authenticated
  using (user_id = (select auth.uid()));

-- 쓰기는 트리거(소유자 권한)만. 로그인 사용자는 본인 행 읽기만, 비로그인은 없음
revoke all on public.weekly_activity from public, anon, authenticated;
grant select on public.weekly_activity to authenticated;

-- 3) 프로필 열 권한: team_id 회수, league_opt_in 허용 ---------------------
revoke update on public.profiles from authenticated;
grant update (display_name, job_mode, league_opt_in) on public.profiles to authenticated;

-- 팀이 바뀌면 이름 공개를 끈다 (어떤 경로로 바꾸든)
create function public.reset_league_opt_in_on_team_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.team_id is distinct from old.team_id then
    new.league_opt_in := false;
  end if;
  return new;
end $$;
revoke execute on function public.reset_league_opt_in_on_team_change() from public, anon, authenticated;

create trigger profiles_team_change_resets_opt_in
  before update of team_id on public.profiles
  for each row execute function public.reset_league_opt_in_on_team_change();

-- 4) 스냅샷 저장 → 주간 합계 ----------------------------------------------
create function public.record_weekly_activity() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_week date := date_trunc('week', (now() at time zone 'Asia/Seoul'))::date;
  v_old jsonb := case when tg_op = 'UPDATE' then old.data else '{}'::jsonb end;
  v_new jsonb := new.data;
  v_old_xp numeric;
  v_new_xp numeric;
  v_mark numeric;
  v_xp int;
  v_added text[];
  v_day jsonb;
  v_day_date date;
  v_daily boolean := false;
begin
  v_old_xp := case when jsonb_typeof(v_old -> 'xp') = 'number' then (v_old ->> 'xp')::numeric else 0 end;
  v_new_xp := case when jsonb_typeof(v_new -> 'xp') = 'number' then (v_new ->> 'xp')::numeric else 0 end;
  select max(w.xp_mark) into v_mark from public.weekly_activity w where w.user_id = new.user_id;
  v_xp := least(greatest(v_new_xp - greatest(v_old_xp, coalesce(v_mark, 0)), 0), 500)::int;

  -- 새로 완료한 시나리오 (이전 스냅샷에 없던 id, 저장 1회 최대 10개)
  select coalesce(array_agg(n.id order by n.id), '{}') into v_added
  from (
    select distinct x.id
    from jsonb_array_elements_text(
      case when jsonb_typeof(v_new -> 'completedScenarios') = 'array' then v_new -> 'completedScenarios' else '[]'::jsonb end
    ) as x(id)
    where x.id <> '' and char_length(x.id) <= 200
      and not exists (
        select 1 from jsonb_array_elements_text(
          case when jsonb_typeof(v_old -> 'completedScenarios') = 'array' then v_old -> 'completedScenarios' else '[]'::jsonb end
        ) as o(id)
        where o.id = x.id)
    order by x.id
    limit 10
  ) n;

  -- 3분 도전: 그날 카드를 모두 마쳤는지 (날짜는 이번 주 안, 오늘 이전)
  v_day := v_new #> '{challenge,day}';
  if jsonb_typeof(v_day) = 'object'
     and jsonb_typeof(v_day -> 'date') = 'string'
     and (v_day ->> 'date') ~ '^\d{4}-\d{2}-\d{2}$'
     and jsonb_typeof(v_day -> 'cardIds') = 'array'
     and jsonb_array_length(v_day -> 'cardIds') > 0
     and jsonb_typeof(v_day -> 'answers') = 'object'
     and not exists (
       select 1 from jsonb_array_elements_text(v_day -> 'cardIds') as c(id)
       where not ((v_day -> 'answers') ? c.id))
  then
    begin
      v_day_date := (v_day ->> 'date')::date;
    exception when others then
      v_day_date := null;
    end;
    v_daily := v_day_date is not null and v_day_date between v_week and v_today;
  end if;

  if v_xp = 0 and cardinality(v_added) = 0 and not v_daily then
    return new;
  end if;

  insert into public.weekly_activity as w (user_id, week_start, xp, scenario_ids, daily_days, last_daily_on, xp_mark)
  values (
    new.user_id, v_week, v_xp, v_added,
    case when v_daily then 1 else 0 end,
    case when v_daily then v_day_date end,
    greatest(coalesce(v_mark, 0), v_new_xp)
  )
  on conflict (user_id, week_start) do update set
    xp = least(w.xp + excluded.xp, 100000),
    scenario_ids = array(
      select distinct s from unnest(w.scenario_ids || excluded.scenario_ids) as s order by s limit 50),
    daily_days = least(w.daily_days + case
      when excluded.last_daily_on is not null
           and excluded.last_daily_on > coalesce(w.last_daily_on, '-infinity'::date) then 1 else 0 end, 7),
    last_daily_on = greatest(w.last_daily_on, excluded.last_daily_on),
    xp_mark = greatest(w.xp_mark, excluded.xp_mark),
    updated_at = now();

  -- 보존 기간: 8주 지난 주 행은 지운다 (이번 주 행이 xp_mark 를 이어받는다)
  delete from public.weekly_activity w where w.user_id = new.user_id and w.week_start < v_week - 56;
  return new;
exception when others then
  -- 집계 실패가 진도 저장을 막지 않게 한다 (진도가 원본, 집계는 부가 기능)
  raise warning 'record_weekly_activity skipped: %', sqlstate;
  return new;
end $$;
revoke execute on function public.record_weekly_activity() from public, anon, authenticated;

create trigger learner_progress_weekly_activity
  after insert or update of data on public.learner_progress
  for each row execute function public.record_weekly_activity();

-- 5) 읽기 함수: 내 팀 이번 주 합계 -----------------------------------------
-- 팀이 없으면 0행. 팀원 개인 값은 돌려주지 않고 합계와 "내" 값만.
create function public.my_team_week()
returns table (
  team_name text,
  week_start date,
  member_count int,
  scenarios int,
  daily_days int,
  weekly_goal int,
  my_xp int,
  my_scenarios int,
  my_daily_days int,
  opted_in boolean
)
language sql stable security definer set search_path = ''
as $$
  with me as (
    select p.id, p.team_id, p.league_opt_in from public.profiles p
    where p.id = auth.uid() and p.team_id is not null
  ),
  wk as (select date_trunc('week', (now() at time zone 'Asia/Seoul'))::date as d),
  members as (
    select p.id from public.profiles p join me on p.team_id = me.team_id
  )
  select
    t.name,
    wk.d,
    (select count(*)::int from members),
    coalesce(sum(cardinality(w.scenario_ids)), 0)::int,
    coalesce(sum(w.daily_days), 0)::int,
    t.weekly_goal,
    coalesce(sum(w.xp) filter (where w.user_id = me.id), 0)::int,
    coalesce(sum(cardinality(w.scenario_ids)) filter (where w.user_id = me.id), 0)::int,
    coalesce(sum(w.daily_days) filter (where w.user_id = me.id), 0)::int,
    me.league_opt_in
  from me
  join public.teams t on t.id = me.team_id
  cross join wk
  left join public.weekly_activity w
    on w.week_start = wk.d and w.user_id in (select m.id from members m)
  group by t.name, wk.d, t.weekly_goal, me.id, me.league_opt_in
$$;

-- 6) 읽기 함수: 이름을 공개한 내 팀원의 이번 주 XP --------------------------
-- 이름 공개(league_opt_in)를 켰고 이번 주 XP가 있는 사람만. 나머지는 팀 합계에만 들어간다.
-- 공개를 끄면 다음 호출부터 바로 빠진다 (저장된 순위표 없음).
create function public.my_team_ranking()
returns table (display_name text, weekly_xp int, is_me boolean)
language sql stable security definer set search_path = ''
as $$
  select
    coalesce(nullif(btrim(p.display_name), ''), '이름 없음'),
    w.xp,
    p.id = auth.uid()
  from public.profiles me
  join public.profiles p on p.team_id = me.team_id and p.league_opt_in
  join public.weekly_activity w
    on w.user_id = p.id
   and w.week_start = date_trunc('week', (now() at time zone 'Asia/Seoul'))::date
   and w.xp > 0
  where me.id = auth.uid() and me.team_id is not null
  order by w.xp desc, 1
$$;

-- 7) 관리자: 팀원 소속 지정 (null 이면 소속 해제) ----------------------------
create function public.set_member_team(p_user_id uuid, p_team_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  update public.profiles set team_id = p_team_id where id = p_user_id;
  if not found then
    raise exception 'no such user' using errcode = 'P0002';
  end if;
end $$;

-- 함수 권한: 로그인 사용자만 (비로그인 호출 불가)
revoke execute on function public.my_team_week() from public, anon;
revoke execute on function public.my_team_ranking() from public, anon;
revoke execute on function public.set_member_team(uuid, uuid) from public, anon;
grant execute on function public.my_team_week() to authenticated, service_role;
grant execute on function public.my_team_ranking() to authenticated, service_role;
grant execute on function public.set_member_team(uuid, uuid) to authenticated, service_role;
