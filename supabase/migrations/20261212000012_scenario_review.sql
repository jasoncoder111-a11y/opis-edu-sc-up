-- 시나리오 초안 적재(pipeline/load.py) + 사람 검수·게시(/admin/scenarios) (T2.14, T6.3, 03_PRD F-ADM-03·04)
-- AI 검수루프 통과선은 그대로 두고, 미달(needs_attention) 초안도 사람이 검토해 게시할 수 있게 한다.
-- 표 권한은 늘리지 않는다: 검수 쓰기는 기존 RLS(scenarios/scenes/choices_staff_write, reviews_staff_insert)를 그대로 탄다.
-- 적재는 파이프라인이 DB 소유자 연결(SUPABASE_DB_URL)로 하므로 별도 권한이 필요 없다.

-- 1) 앱 Scenario 모양에 맞춘 열 ------------------------------------------
alter table public.scenarios
  add column cause_chain text[] not null default '{}',
  add column lessons text[] not null default '{}',
  -- 사람이 게시한 시각. 게시 때 채우고 내리기·반려 때 비운다 (학습자 화면 "사람 검수" 표시 근거)
  add column reviewed_at timestamptz;
create index scenarios_event_mode_idx on public.scenarios (event_id, job_mode, version);

alter table public.choices
  add column seq int not null default 0,                 -- 장면 안 선택지 순서
  add column evidence text[] not null default '{}';      -- 인용 쪽 원문 발췌 (검수 화면 대조용)

-- 2) 검수루프 기록: 파이프라인 qa_runs.json을 그대로 옮길 자리 --------------
-- generator_profile/evaluator_profile(uuid)은 DB ai_profiles 연동 전이라 비워 두고, 이름은 details에 남긴다.
alter table public.qa_runs
  add column generator_model text,
  add column evaluator_model text,
  add column rule_problems jsonb not null default '[]',
  add column warnings jsonb not null default '[]',
  add column details jsonb not null default '{}';        -- {generator_profile, evaluator_profile, normalized}
create index qa_runs_target_idx on public.qa_runs (target_type, target_id, iteration);

alter table public.ai_provenance
  add column profile_name text,
  add column models_used text[] not null default '{}';

-- 3) 검수 결정: 게시(approve)·반려(request_changes)에 내리기(unpublish)를 더한다 --
alter table public.reviews drop constraint reviews_decision_check;
alter table public.reviews add constraint reviews_decision_check
  check (decision in ('approve', 'request_changes', 'unpublish'));

-- 4) 시나리오 검수 동작 1회 = 상태 변경(시나리오·장면·선택지) + reviews 1행을 한 트랜잭션으로 ----
-- security invoker: 호출한 사용자 권한(RLS)으로 실행된다. 스태프가 아니면 처음에 거절한다.
--   publish   : draft/review → published, reviewed_at=now(). 같은 사건·직무의 이전 게시 버전은 draft로 내린다
--   send_back : draft/review → draft, 사유(comment) 필수 → 다음 refine 입력 (pipeline/README)
--   unpublish : published → review (검수 대기열로 되돌림), reviewed_at 비움
create function public.review_scenario(p_scenario_id uuid, p_action text, p_note text default null)
returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_status text;
  v_event uuid;
  v_mode text;
  v_version int;
  v_new text;
  v_decision text;
  v_old record;
begin
  if v_uid is null or not public.is_staff() then
    raise exception '검수 권한이 없습니다' using errcode = '42501';
  end if;
  if v_note is not null and length(v_note) > 2000 then
    raise exception '메모는 2000자 이하로 적어 주세요' using errcode = '22023';
  end if;

  select s.status, s.event_id, s.job_mode, s.version into v_status, v_event, v_mode, v_version
    from public.scenarios s where s.id = p_scenario_id for update;
  if not found then
    raise exception '시나리오를 찾을 수 없습니다' using errcode = 'P0002';
  end if;

  if p_action = 'publish' and v_status in ('draft', 'review') then
    v_new := 'published'; v_decision := 'approve';
  elsif p_action = 'send_back' and v_status in ('draft', 'review') then
    if v_note is null then
      raise exception '반려 사유를 적어 주세요' using errcode = '22023';
    end if;
    v_new := 'draft'; v_decision := 'request_changes';
  elsif p_action = 'unpublish' and v_status = 'published' then
    v_new := 'review'; v_decision := 'unpublish';
  else
    raise exception '지금 상태(%)에서 할 수 없는 동작입니다: %', v_status, p_action using errcode = '22023';
  end if;

  -- 새 버전을 게시하면 같은 사건·직무의 다른 게시 시나리오는 내린다 (학습자에게는 한 버전만)
  if v_new = 'published' then
    for v_old in
      select s.id, s.version from public.scenarios s
      where s.event_id = v_event and s.job_mode = v_mode and s.status = 'published' and s.id <> p_scenario_id
      for update
    loop
      update public.scenarios set status = 'draft', reviewed_at = null where id = v_old.id;
      update public.scenes set status = 'draft' where scenario_id = v_old.id;
      update public.choices c set status = 'draft' from public.scenes sc where sc.id = c.scene_id and sc.scenario_id = v_old.id;
      insert into public.reviews (target_type, target_id, reviewer_id, decision, comment)
        values ('scenario', v_old.id, v_uid, 'unpublish', format('새 버전(v%s) 게시로 내림', v_version));
    end loop;
  end if;

  update public.scenarios
    set status = v_new, reviewed_at = case when v_new = 'published' then now() else null end
    where id = p_scenario_id;
  update public.scenes set status = v_new where scenario_id = p_scenario_id;
  update public.choices c set status = v_new from public.scenes sc where sc.id = c.scene_id and sc.scenario_id = p_scenario_id;
  insert into public.reviews (target_type, target_id, reviewer_id, decision, comment)
    values ('scenario', p_scenario_id, v_uid, v_decision, v_note);
  return v_new;
end $$;

revoke execute on function public.review_scenario(uuid, text, text) from public, anon;
grant execute on function public.review_scenario(uuid, text, text) to authenticated;
