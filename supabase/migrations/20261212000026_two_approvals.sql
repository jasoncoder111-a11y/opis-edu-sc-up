-- 시나리오 2인 승인 (T6.3, 03_PRD F-ADM-04·11절 3번 "사건당 2인 검수 후 게시", 04_TRD 6절 ⑦)
-- 동작: review_scenario(…, 'publish')가 "승인"이 된다. 첫 검수자의 승인은 게시하지 않고 "1/2 승인"으로 남고,
--   다른 검수자가 승인할 때 게시된다. 같은 사람이 다시 승인해도 1명이다. 시나리오에만 적용한다(구조화·그림은 그대로 1인).
-- 승인한 내용 = 게시되는 내용:
--   scenarios.content_rev       내용이 바뀔 때마다 트리거가 1씩 올리는 번호
--   scenarios.first_approved_by 지금 내용을 처음 승인한 검수자 (없으면 null)
--   시나리오·장면·선택지 내용이 바뀌면(edit_content, 재적재, 직접 갱신 모두) 트리거가 번호를 올리고 앞선 승인을 지운다.
--   반려·내리기·게시 때도 지운다. 화면은 본 번호(p_seen_rev)를 함께 보내고, 그 사이 내용이 바뀌었으면 거절한다(55000).
-- 동시성: 모든 경로가 scenarios 행을 잠그므로 두 명이 동시에 승인해도 한 번만 게시된다.
-- 기록: 첫 승인은 reviews.decision = 'first_approve', 게시로 이어진 승인은 지금처럼 'approve'.
--   그래서 'approve'는 계속 "게시된 적 있음"을 뜻하고 pipeline/load.py·feedback.py 판정이 그대로 맞는다.
-- 권한: 표 권한·정책은 바꾸지 않는다. 두 열은 로그인 사용자가 직접 못 바꾼다(아래 트리거).
-- 이미 게시된 시나리오는 그대로 둔다. 025(plant_focus)에 의존하지 않는다.

alter table public.reviews drop constraint reviews_decision_check;
alter table public.reviews add constraint reviews_decision_check
  check (decision in ('approve', 'request_changes', 'unpublish', 'edit', 'first_approve'));

alter table public.scenarios
  add column content_rev int not null default 0,
  add column first_approved_by uuid references auth.users (id) on delete set null;

-- 1) 장면·선택지 내용이 바뀌면 시나리오의 번호를 올리고 앞선 승인을 지운다 ----------
-- definer: 검수자가 edit_content로 고칠 때도 아래 2)의 직접 변경 금지에 걸리지 않게 소유자로 갱신한다.
-- 갱신은 승인이 없어도 한다(행 잠금): 고치는 중에 들어온 승인이 기다렸다가 새 번호를 보게 된다.
create function public.touch_scenario_content() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_ignore constant text[] := array['status', 'qa_status', 'qa_iterations'];
  v_parents uuid[] := '{}';
begin
  if tg_op = 'UPDATE' then
    if to_jsonb(new) - v_ignore = to_jsonb(old) - v_ignore then
      return null;
    end if;
  end if;
  if tg_table_name = 'scenes' then
    if tg_op <> 'INSERT' then v_parents := v_parents || old.scenario_id; end if;
    if tg_op <> 'DELETE' then v_parents := v_parents || new.scenario_id; end if;
  else
    if tg_op <> 'INSERT' then v_parents := v_parents || old.scene_id; end if;
    if tg_op <> 'DELETE' then v_parents := v_parents || new.scene_id; end if;
    select coalesce(array_agg(s.scenario_id), '{}') into v_parents from public.scenes s where s.id = any (v_parents);
  end if;
  update public.scenarios set content_rev = content_rev + 1, first_approved_by = null where id = any (v_parents);
  return null;
end $$;
revoke execute on function public.touch_scenario_content() from public, anon, authenticated;

create trigger scenes_touch_scenario after insert or update or delete on public.scenes
  for each row execute function public.touch_scenario_content();
create trigger choices_touch_scenario after insert or update or delete on public.choices
  for each row execute function public.touch_scenario_content();

-- 2) 시나리오 자체 내용(제목·요약·원인 사슬·교훈 등) + 두 열 직접 변경 금지 ----------
-- invoker: current_user로 로그인 사용자의 직접 갱신인지 가른다 (021 guard_status_change와 같은 방식)
create function public.touch_scenario_self() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_ignore constant text[] := array['status', 'qa_status', 'qa_iterations', 'reviewed_at', 'content_rev', 'first_approved_by'];
begin
  if current_user::text in ('authenticated', 'anon')
     and (new.content_rev is distinct from old.content_rev or new.first_approved_by is distinct from old.first_approved_by) then
    raise exception '승인 상태는 검수 화면(검수 함수)으로만 바꿀 수 있습니다' using errcode = '42501';
  end if;
  if to_jsonb(new) - v_ignore is distinct from to_jsonb(old) - v_ignore then
    new.content_rev := old.content_rev + 1;
    new.first_approved_by := null;
  end if;
  return new;
end $$;

create trigger scenarios_touch_self before update on public.scenarios
  for each row execute function public.touch_scenario_self();

-- 3) 검수 함수 -----------------------------------------------------------
-- 인자가 하나 늘어 새로 만든다. p_seen_rev는 기본값이 있어 인자 3개로 부르는 이전 앱도 그대로 동작한다.
--   publish   : draft/review. 첫 승인 → review로 두고 'approved_once'를 돌려준다(게시 안 함).
--               같은 사람이 다시 → 바뀌는 것 없이 'approved_once'. 다른 사람 → 게시하고 'published'
--   send_back : draft/review → draft, 사유 필수, 앞선 승인 무효
--   unpublish : published → review (다시 2명이 승인해야 게시)
drop function public.review_scenario(uuid, text, text);
create function public.review_scenario(p_scenario_id uuid, p_action text, p_note text default null, p_seen_rev int default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_status text;
  v_event uuid;
  v_mode text;
  v_version int;
  v_rev int;
  v_first uuid;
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

  select s.status, s.event_id, s.job_mode, s.version, s.content_rev, s.first_approved_by
    into v_status, v_event, v_mode, v_version, v_rev, v_first
    from public.scenarios s where s.id = p_scenario_id for update;
  if not found then
    raise exception '시나리오를 찾을 수 없습니다' using errcode = 'P0002';
  end if;

  if p_action = 'publish' and v_status in ('draft', 'review') then
    if p_seen_rev is not null and p_seen_rev <> v_rev then
      raise exception '화면을 연 뒤 내용이 바뀌었습니다' using errcode = '55000';
    end if;
    if v_first = v_uid then
      return 'approved_once';
    elsif v_first is null then
      v_new := 'review'; v_decision := 'first_approve';
    else
      v_new := 'published'; v_decision := 'approve';
    end if;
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
    set status = v_new,
        reviewed_at = case when v_new = 'published' then now() else null end,
        first_approved_by = case when v_decision = 'first_approve' then v_uid else null end
    where id = p_scenario_id;
  update public.scenes set status = v_new where scenario_id = p_scenario_id;
  update public.choices c set status = v_new from public.scenes sc where sc.id = c.scene_id and sc.scenario_id = p_scenario_id;
  insert into public.reviews (target_type, target_id, reviewer_id, decision, comment)
    values ('scenario', p_scenario_id, v_uid, v_decision, v_note);
  return case when v_decision = 'first_approve' then 'approved_once' else v_new end;
end $$;

-- 함수 권한: 전과 같다. 로그인 사용자만 (스태프 여부는 함수 안에서 검사), 비로그인 호출 불가
revoke execute on function public.review_scenario(uuid, text, text, int) from public, anon;
grant execute on function public.review_scenario(uuid, text, text, int) to authenticated;
