-- 결과 시트 동료 통계 (T3.7, 03_PRD F-SIM-05, 05_UXUI 5.4 "동료 62%도 A를 골랐어요", 04_TRD 4절 scene_choice_stats)
-- 원천은 기존 attempts·answers 표(003). 지금까지 아무도 쓰지 않아 006의 scene_choice_stats는 늘 0이었다.
--   record_scene_answer(choice): 학습자가 게시된 사건·시나리오·장면에서 고른 선택지를 장면마다 "첫 선택 1건"만 남긴다.
--     (다시 풀기는 이미 결과를 본 뒤라 통계에 넣지 않는다.) 게시되지 않았거나 없는 선택지는 조용히 무시한다.
--     attempts·answers 직접 쓰기 권한은 거둔다 → 학습자 쓰기는 이 함수로만.
--   scene_choice_stats(scene): 006을 지우고 다시 만든다(반환 모양이 바뀜). 개인 선택 짐작을 줄이려고
--     1) 부른 사람이 그 장면에 이미 답했을 때만, 그 사람 첫 선택의 동료 비율 1행만 돌려준다 (다른 선택지·정확한 수·총원 없음)
--     2) 사람마다 그 장면의 첫 응답 1건만 세고, 부른 본인은 뺀다 ("동료")
--     3) 응답한 동료가 5명 미만이면 아무 행도 돌려주지 않는다. 문서에 최소 표본 수가 없어 5로 정했다
--     4) 비율은 10% 단위: 고른 동료가 없으면 0, 모두 골랐으면 100, 그 밖은 가장 가까운 10의 배수를 10~90으로 묶는다
--   둘 다 security definer·search_path='', 비로그인 실행 불가. 사용자 id는 돌려주지 않는다.

create index if not exists answers_choice_idx on public.answers (choice_id);
create index if not exists answers_attempt_idx on public.answers (attempt_id);
create index if not exists attempts_user_scenario_idx on public.attempts (user_id, scenario_id);

-- 학습자 쓰기는 record_scene_answer로만 (009가 준 표 권한을 거둔다. 읽기 정책·권한은 그대로)
revoke insert on public.answers, public.attempts from authenticated;

create function public.record_scene_answer(p_choice_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_scene uuid;
  v_scenario uuid;
  v_attempt uuid;
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;

  select s.id, s.scenario_id into v_scene, v_scenario
  from public.choices c
  join public.scenes s on s.id = c.scene_id and s.status = 'published'
  join public.scenarios sc on sc.id = s.scenario_id and sc.status = 'published'
  join public.events e on e.id = sc.event_id and e.status = 'published'
  where c.id = p_choice_id and c.status = 'published';
  if v_scene is null then
    return;
  end if;

  -- 같은 사용자·장면의 동시 요청이 둘 다 "첫 선택"으로 들어가지 않게 잠근다 (트랜잭션 끝에 풀림)
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text || ':' || v_scene::text, 28));

  if exists (
    select 1
    from public.answers a
    join public.attempts t on t.id = a.attempt_id
    join public.choices c on c.id = a.choice_id
    where t.user_id = v_uid and c.scene_id = v_scene
  ) then
    return;
  end if;

  select t.id into v_attempt
  from public.attempts t
  where t.user_id = v_uid and t.scenario_id = v_scenario
  order by t.started_at, t.id
  limit 1;
  if v_attempt is null then
    insert into public.attempts (user_id, scenario_id) values (v_uid, v_scenario) returning id into v_attempt;
  end if;

  insert into public.answers (attempt_id, choice_id) values (v_attempt, p_choice_id);
end;
$$;
revoke execute on function public.record_scene_answer(uuid) from public, anon;
grant execute on function public.record_scene_answer(uuid) to authenticated, service_role;

drop function public.scene_choice_stats(uuid);
create function public.scene_choice_stats(p_scene_id uuid)
returns table (choice_id uuid, share_pct int)
language sql stable security definer set search_path = ''
as $$
  with scene as (
    select s.id
    from public.scenes s
    join public.scenarios sc on sc.id = s.scenario_id and sc.status = 'published'
    join public.events e on e.id = sc.event_id and e.status = 'published'
    where s.id = p_scene_id and s.status = 'published'
  ),
  firsts as (
    -- 사람마다 이 장면의 첫 응답 1건 (게시 선택지만)
    select distinct on (t.user_id) t.user_id, a.choice_id
    from public.answers a
    join public.attempts t on t.id = a.attempt_id
    join public.choices c on c.id = a.choice_id and c.status = 'published'
    where c.scene_id = (select id from scene)
    order by t.user_id, a.answered_at, a.id
  ),
  mine as (
    select f.choice_id from firsts f where f.user_id = auth.uid()
  ),
  k as (
    select m.choice_id,
           count(f.user_id) filter (where f.choice_id = m.choice_id) as n,
           count(f.user_id) as total
    from mine m
    left join firsts f on f.user_id <> auth.uid()
    group by m.choice_id
  )
  select k.choice_id,
         case
           when k.n = 0 then 0
           when k.n = k.total then 100
           else least(90, greatest(10, (round(10.0 * k.n / k.total) * 10)::int))
         end
  from k
  where k.total >= 5
$$;
revoke execute on function public.scene_choice_stats(uuid) from public, anon;
grant execute on function public.scene_choice_stats(uuid) to authenticated, service_role;
