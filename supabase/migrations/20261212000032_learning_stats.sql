-- 학습 통계와 학습자 신호 재검토 등록 (T6.7, 03_PRD F-ADM-07, 04_TRD 6-1절 학습자 신호·6-2절 review-signals.yml·10절 /admin/stats, 05_UXUI 5.9)
-- 원천: 028의 attempts·answers(장면마다 사람별 첫 선택 1건) + 027의 content_reports(장면 신고).
-- 범위: 게시된 사건·시나리오·장면만. 사용자 id·이메일·신고 글은 돌려주지 않는다(집계만).
--   learning_scene_base()       내부용 장면별 집계. 누구도 직접 못 부른다(아래 두 함수가 소유자 권한으로 부름)
--   learning_signals(...)       신호 규칙 한 곳: 응답 5명 이상에서 최선 선택 비율 10% 미만·95% 초과, 신고 3건 이상
--   admin_learning_stats()      /admin/stats 읽기. 관리자만(42501). 응답 5명 미만이면 비율은 null(작은 수로 개인 선택 짐작 방지, 028과 같은 5)
--   flag_review_signals(apply)  review-signals.yml용. 신호가 있는 장면 목록, apply=true일 때만 scenes.qa_status를 needs_attention으로.
--                               로그인 사용자·anon·service_role 모두 못 부른다(DB 소유자 연결만, SUPABASE_DB_URL)
-- 최소 표본 5는 문서에 없어 028과 같게 정했다. 비율 경계(10%·95%)·신고 3건은 04_TRD 6-1절 그대로.
-- 시나리오의 qa_status는 바꾸지 않는다(학습자 ⓘ 패널·검수 배지 뜻이 바뀌므로). 장면 단위로만 표시한다.

create function public.learning_scene_base()
returns table (scene_id uuid, scenario_id uuid, learners int, best_learners int, reports int)
language sql stable set search_path = ''
as $$
  with pub as (
    select sc.id as scene_id, sc.scenario_id
    from public.scenes sc
    join public.scenarios s on s.id = sc.scenario_id and s.status = 'published'
    join public.events e on e.id = s.event_id and e.status = 'published'
    where sc.status = 'published'
  ),
  firsts as (
    -- 사람마다 장면의 첫 응답 1건 (게시 선택지만, 028 scene_choice_stats와 같은 기준)
    select distinct on (t.user_id, c.scene_id) t.user_id, c.scene_id, c.is_best
    from public.answers a
    join public.attempts t on t.id = a.attempt_id
    join public.choices c on c.id = a.choice_id and c.status = 'published'
    join pub p on p.scene_id = c.scene_id
    order by t.user_id, c.scene_id, a.answered_at, a.id
  ),
  agg as (
    select f.scene_id, count(*)::int as learners, count(*) filter (where f.is_best)::int as best_learners
    from firsts f group by f.scene_id
  ),
  rep as (
    select r.target_id as scene_id, count(*)::int as reports
    from public.content_reports r where r.target_type = 'scene' group by r.target_id
  )
  select p.scene_id, p.scenario_id,
         coalesce(agg.learners, 0), coalesce(agg.best_learners, 0), coalesce(rep.reports, 0)
  from pub p
  left join agg on agg.scene_id = p.scene_id
  left join rep on rep.scene_id = p.scene_id
$$;
revoke execute on function public.learning_scene_base() from public, anon, authenticated, service_role;

-- 'low_best' 최선 선택 10% 미만 · 'high_best' 95% 초과 · 'reports' 신고 3건 이상 (응답 5명 미만이면 비율 신호 없음)
create function public.learning_signals(p_learners int, p_best int, p_reports int)
returns text[]
language sql immutable set search_path = ''
as $$
  select array_remove(array[
    case when p_learners >= 5 and p_best * 100 < p_learners * 10 then 'low_best' end,
    case when p_learners >= 5 and p_best * 100 > p_learners * 95 then 'high_best' end,
    case when p_reports >= 3 then 'reports' end
  ], null)
$$;
revoke execute on function public.learning_signals(int, int, int) from public, anon, authenticated, service_role;

create function public.admin_learning_stats()
returns table (
  scenario_id uuid, scenario_title text, job_mode text,
  event_folder text, event_date date, event_unit text,
  started int, completed int, completion_pct int,
  scene_id uuid, scene_seq int,
  learners int, best_pct int, reports int,
  signals text[], flagged boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception '관리자만 볼 수 있습니다' using errcode = '42501';
  end if;
  return query
  with b as (select * from public.learning_scene_base()),
  firsts as (
    -- 시나리오 완료 = 그 시나리오의 게시 장면에 모두 첫 응답이 있음
    select distinct t.user_id, c.scene_id, b.scenario_id
    from public.answers a
    join public.attempts t on t.id = a.attempt_id
    join public.choices c on c.id = a.choice_id and c.status = 'published'
    join b on b.scene_id = c.scene_id
  ),
  per_user as (
    select f.scenario_id, f.user_id, count(*) as answered from firsts f group by f.scenario_id, f.user_id
  ),
  scen as (
    select b.scenario_id, count(*) as scene_count from b group by b.scenario_id
  ),
  comp as (
    select s.scenario_id,
           count(u.user_id)::int as started,
           count(u.user_id) filter (where u.answered = s.scene_count)::int as completed
    from scen s left join per_user u on u.scenario_id = s.scenario_id
    group by s.scenario_id
  )
  select b.scenario_id, s.title, s.job_mode,
         e.source_folder, e.event_date, e.unit,
         comp.started, comp.completed,
         case when comp.started >= 5 then round(100.0 * comp.completed / comp.started)::int end,
         b.scene_id, sc.seq,
         b.learners,
         case when b.learners >= 5 then round(100.0 * b.best_learners / b.learners)::int end,
         b.reports,
         public.learning_signals(b.learners, b.best_learners, b.reports),
         sc.qa_status = 'needs_attention'
  from b
  join public.scenes sc on sc.id = b.scene_id
  join public.scenarios s on s.id = b.scenario_id
  join public.events e on e.id = s.event_id
  join comp on comp.scenario_id = b.scenario_id
  order by e.event_date desc, s.title, s.id, sc.seq;
end $$;
revoke execute on function public.admin_learning_stats() from public, anon;
grant execute on function public.admin_learning_stats() to authenticated;

create function public.flag_review_signals(p_apply boolean default false)
returns table (scene_id uuid, scenario_title text, event_folder text, scene_seq int, signals text[], newly_flagged boolean)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  return query
  with sig as (
    select b.scene_id, b.scenario_id, public.learning_signals(b.learners, b.best_learners, b.reports) as signals
    from public.learning_scene_base() b
  ),
  hit as (select * from sig where cardinality(sig.signals) > 0),
  upd as (
    update public.scenes sc set qa_status = 'needs_attention'
    from hit
    where p_apply and sc.id = hit.scene_id and sc.qa_status <> 'needs_attention'
    returning sc.id
  ),
  was as (
    select sc.id, sc.qa_status from public.scenes sc join hit on hit.scene_id = sc.id
  )
  select hit.scene_id, s.title, e.source_folder, sc.seq, hit.signals,
         case when p_apply then upd.id is not null else was.qa_status <> 'needs_attention' end
  from hit
  join public.scenes sc on sc.id = hit.scene_id
  join public.scenarios s on s.id = hit.scenario_id
  join public.events e on e.id = s.event_id
  join was on was.id = hit.scene_id
  left join upd on upd.id = hit.scene_id
  order by e.event_date desc, s.title, sc.seq;
end $$;
revoke execute on function public.flag_review_signals(boolean) from public, anon, authenticated, service_role;
