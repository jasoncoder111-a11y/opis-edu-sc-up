-- 검수 화면 내용 고치기 + 고친 기록 (T6.3, 05_UXUI 5.9 "우측 생성 콘텐츠 편집")
-- 왜 마이그레이션이 필요한가:
--   1) 기록: 기존 reviews 표를 그대로 쓰되 decision에 'edit'을 더한다(CHECK 제약 변경 1줄). 새 표는 만들지 않는다.
--      'request_changes'로 남기면 pipeline/feedback.py가 반려 사유로 읽어 재생성 입력에 섞이고,
--      'approve'로 남기면 pipeline/load.py가 "승인받은 시나리오"로 오해한다 → 별도 값이 필요하다.
--   2) 한 번에: 내용 한 칸 고치기 + reviews 1행을 한 트랜잭션으로 묶는다(review_scenario·review_structure와 같은 방식).
--      앱이 표를 고친 뒤 기록을 따로 쓰면, 중간 실패 때 기록 없는 수정이 남는다.
-- 함수는 security invoker: 호출한 사용자 권한 그대로 실행되므로 기존 RLS(*_staff_write, reviews_staff_insert)와
--   게시 상태 가드(021)가 그대로 적용된다. 바꿀 수 있는 것은 아래 목록의 내용 열뿐이고 status·reviewed_at은 못 건드린다.
-- 기록 모양: target_type·target_id는 검수 화면 이력과 같은 단위(시나리오 'scenario' / 사건 구조화 'event_structure'),
--   reason_code = '표.열', comment = {"id": 행 id, "before": 이전 값, "after": 새 값} (JSON 글자). 값이 같으면 아무것도 안 한다.
-- 표 권한·정책은 바꾸지 않는다.

alter table public.reviews drop constraint reviews_decision_check;
alter table public.reviews add constraint reviews_decision_check
  check (decision in ('approve', 'request_changes', 'unpublish', 'edit'));

create function public.edit_content(p_table text, p_id uuid, p_column text, p_value jsonb)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_old jsonb;
  v_new jsonb;
  v_target uuid;
  v_target_type text;
  v_n int;
  -- 빈 값(null)도 JSON null로 받는다 (API가 JSON null을 SQL null로 넘기므로)
  v_value jsonb := coalesce(p_value, 'null'::jsonb);
begin
  if v_uid is null or not public.is_staff() then
    raise exception '검수 권한이 없습니다' using errcode = '42501';
  end if;
  -- 고칠 수 있는 내용 열 (앱 src/domain/contentEdit.ts EDIT_FIELDS와 같게 유지)
  if p_id is null or p_table is null or p_column is null or (p_table, p_column) not in (
    ('scenes', 'narrative'), ('scenes', 'question'), ('scenes', 'visible_info'),
    ('choices', 'label'), ('choices', 'outcome_text'), ('choices', 'why_plausible'), ('choices', 'missed_cues'),
    ('choices', 'correct_action'), ('choices', 'evidence'), ('choices', 'citations'),
    ('timeline_items', 'description'), ('timeline_items', 'source_page'),
    ('causes', 'description'), ('causes', 'source_page'),
    ('actions', 'description'), ('actions', 'due_text'),
    ('lessons', 'text')
  ) then
    raise exception '고칠 수 없는 항목입니다' using errcode = '22023';
  end if;

  -- 대상 행을 잠그고 이전 값과 기록 대상(시나리오 / 사건)을 읽는다
  if p_table = 'scenes' then
    execute format('select to_jsonb(t.%I), t.scenario_id from public.scenes t where t.id = $1 for update', p_column)
      into v_old, v_target using p_id;
    v_target_type := 'scenario';
  elsif p_table = 'choices' then
    execute format('select to_jsonb(t.%I), s.scenario_id from public.choices t join public.scenes s on s.id = t.scene_id
                    where t.id = $1 for update of t', p_column)
      into v_old, v_target using p_id;
    v_target_type := 'scenario';
  else
    execute format('select to_jsonb(t.%I), t.event_id from public.%I t where t.id = $1 for update', p_column, p_table)
      into v_old, v_target using p_id;
    v_target_type := 'event_structure';
  end if;
  if v_target is null then
    raise exception '항목을 찾지 못했습니다' using errcode = 'P0002';
  end if;

  -- 새 값을 그 열 형식으로 바꿔 본다 (형식이 틀리면 여기서 오류)
  execute format('select to_jsonb((jsonb_populate_record(null::public.%I, $1)).%I)', p_table, p_column)
    into v_new using jsonb_build_object(p_column, v_value);
  if v_new is not distinct from v_old then
    return false;
  end if;

  execute format('update public.%1$I set %2$I = (jsonb_populate_record(null::public.%1$I, $1)).%2$I where id = $2', p_table, p_column)
    using jsonb_build_object(p_column, v_value), p_id;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception '고칠 권한이 없습니다' using errcode = '42501';
  end if;

  insert into public.reviews (target_type, target_id, reviewer_id, decision, reason_code, comment)
    values (v_target_type, v_target, v_uid, 'edit', p_table || '.' || p_column,
            jsonb_build_object('id', p_id, 'before', v_old, 'after', v_new)::text);
  return true;
end $$;

-- 함수 권한: 로그인 사용자만 (스태프 여부는 함수 안에서 검사). 비로그인 호출 불가
revoke execute on function public.edit_content(text, uuid, text, jsonb) from public, anon;
grant execute on function public.edit_content(text, uuid, text, jsonb) to authenticated;
