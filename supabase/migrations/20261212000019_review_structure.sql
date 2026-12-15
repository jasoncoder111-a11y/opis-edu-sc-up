-- 구조화(타임라인·원인·조치·교훈) 게시·내리기를 한 트랜잭션으로 (T6.3, /admin/structure)
-- 전에는 앱이 네 표를 따로 바꾸고 reviews를 마지막에 써서, 중간에 실패하면 일부 표만 게시되고 기록이 없었다.
-- 그 사이 재적재(pipeline/load.py)가 돌면 옛 출처 기록 아래 새·옛 내용이 섞여 게시될 수 있었다.
-- 이제 네 표 상태 변경 + reviews 1행을 이 함수 하나로 바꾼다 (모두 되거나 아무것도 안 됨).
-- 동작은 그대로: 게시 = draft/review → published, 내리기 = published → review. 바뀐 행이 없으면 기록도 남기지 않는다.
-- 누가: 스태프(검수자 reviewer·관리자 admin), 1인 게시(결정 12-15). reviews.target_type에는 CHECK가 없어 'event_structure'를 그대로 쓴다.
-- 표 권한·정책은 바꾸지 않는다.

create function public.review_structure(p_event_id uuid, p_action text)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_from text[];
  v_to text;
  v_decision text;
  v_n int;
  v_changed int := 0;
begin
  if v_uid is null or not public.is_staff() then
    raise exception '검수 권한이 없습니다' using errcode = '42501';
  end if;
  if p_event_id is null then
    raise exception '사건을 골라 주세요' using errcode = '22023';
  end if;

  if p_action = 'publish' then
    v_from := array['draft', 'review']; v_to := 'published'; v_decision := 'approve';
  elsif p_action = 'unpublish' then
    v_from := array['published']; v_to := 'review'; v_decision := 'unpublish';
  else
    raise exception '할 수 없는 동작입니다: %', p_action using errcode = '22023';
  end if;

  -- 그 사건의 구조화 행을 잠가 동시에 누른 게시·내리기가 차례로 실행되게 한다 (적재와 같은 표 순서)
  perform 1 from public.timeline_items where event_id = p_event_id for update;
  perform 1 from public.causes where event_id = p_event_id for update;
  perform 1 from public.actions where event_id = p_event_id for update;
  perform 1 from public.lessons where event_id = p_event_id for update;

  update public.timeline_items set status = v_to where event_id = p_event_id and status = any (v_from);
  get diagnostics v_n = row_count; v_changed := v_changed + v_n;
  update public.causes set status = v_to where event_id = p_event_id and status = any (v_from);
  get diagnostics v_n = row_count; v_changed := v_changed + v_n;
  update public.actions set status = v_to where event_id = p_event_id and status = any (v_from);
  get diagnostics v_n = row_count; v_changed := v_changed + v_n;
  update public.lessons set status = v_to where event_id = p_event_id and status = any (v_from);
  get diagnostics v_n = row_count; v_changed := v_changed + v_n;

  -- 누가 언제 게시·내렸는지 남긴다 (시나리오 검수와 같은 reviews 표)
  if v_changed > 0 then
    insert into public.reviews (target_type, target_id, reviewer_id, decision)
      values ('event_structure', p_event_id, v_uid, v_decision);
  end if;
  return v_changed;
end $$;

-- 함수 권한: 로그인 사용자만 (스태프 여부는 함수 안에서 검사). 비로그인 호출 불가
revoke execute on function public.review_structure(uuid, text) from public, anon;
grant execute on function public.review_structure(uuid, text) to authenticated;
