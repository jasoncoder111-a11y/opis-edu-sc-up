-- 보안 점검(T8.4) 후속: 게시 상태(status)를 검수 함수 밖에서 직접 바꾸지 못하게 한다 (04_TRD 5절)
-- 문제: *_staff_write 갱신 정책(events·scenarios·scenes·choices·timeline_items·causes·actions·lessons)이
--   스태프에게 행 전체 갱신을 허용해, 검수자가 `update scenarios set status='published'`처럼
--   review_scenario·review_structure(reviews 기록을 남기는 검수 동작)를 건너뛰고 게시할 수 있었다.
-- 방법: 여덟 표에 BEFORE UPDATE 트리거를 달아, 로그인 사용자 역할(authenticated·anon)로 실행 중일 때
--   status(scenarios는 reviewed_at도)가 바뀌면 거절한다(42501).
--   - 검수 함수는 security definer라 함수 안의 갱신은 함수 소유자 역할로 실행된다 → 통과.
--     review_structure(019)는 이미 definer. review_scenario(012)는 invoker였으므로 definer로 바꾼다
--     (함수 첫머리에서 스태프인지 검사하고, 바꾸는 행은 인자로 받은 시나리오와 같은 사건·직무의 이전 게시본뿐).
--   - 적재(pipeline/load.py)는 DB 소유자 연결, 서버 라우트는 service_role → 역할이 달라 통과.
--   - current_user는 API(PostgREST) 요청이 바꿀 수 없다. 트랜잭션 설정값(set_config) 표시 방식보다 위조 여지가 적다.
--   - 사건(events) 게시 상태는 검수 함수가 없으므로 관리자(admin)만 직접 바꿀 수 있게 두고, 바꿀 때 reviews에 1행을 남긴다
--     (target_type 'event'. 게시 → approve, 게시 내림 → unpublish, 그 밖 → request_changes). 검수자는 못 바꾼다.
--   - 상태가 아닌 열(본문·설명 등)의 스태프 편집은 그대로 허용한다(정책 변경 없음).
-- 덤: 009가 로그인 사용자에게 준 insert·delete 권한을 이 여덟 표에서는 거둔다.
--   지금도 insert·delete 정책이 없어 RLS가 막지만, 표 권한으로 한 겹 더 막는다(앱은 이 표에 넣거나 지우지 않는다).

-- 1) review_scenario를 security definer로 ------------------------------------
alter function public.review_scenario(uuid, text, text) security definer;

-- 2) 상태 변경 가드 ------------------------------------------------------------
create function public.guard_status_change() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_changed boolean := new.status is distinct from old.status;
begin
  if tg_table_name = 'scenarios' then
    -- 게시 시각은 학습자 화면 "사람 검수" 표시 근거라 상태와 같이 지킨다
    v_changed := v_changed or new.reviewed_at is distinct from old.reviewed_at;
  end if;
  if not v_changed then
    return new;
  end if;
  -- 소유자(적재)·service_role(서버)·security definer 검수 함수 안이면 통과
  if current_user::text not in ('authenticated', 'anon') then
    return new;
  end if;
  -- 사건 게시 상태: 관리자만 직접, 기록 1행
  if tg_table_name = 'events' and public.is_admin() then
    insert into public.reviews (target_type, target_id, reviewer_id, decision, comment)
      values ('event', new.id, auth.uid(),
        case when new.status = 'published' then 'approve'
             when old.status = 'published' then 'unpublish'
             else 'request_changes' end,
        format('사건 상태 %s → %s', old.status, new.status));
    return new;
  end if;
  raise exception '게시 상태는 검수 화면(검수 함수)으로만 바꿀 수 있습니다' using errcode = '42501';
end $$;

do $$
declare t text;
begin
  foreach t in array array['events','scenarios','scenes','choices','timeline_items','causes','actions','lessons'] loop
    execute format(
      'create trigger %1$s_guard_status before update on public.%1$I for each row execute function public.guard_status_change()', t);
    execute format('revoke insert, delete on public.%I from authenticated', t);
  end loop;
end $$;
