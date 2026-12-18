-- 콘텐츠 신고 "이 문제 이상해요" (T3.7, 05_UXUI 5.4, 04_TRD 5절·6-1절 content_reports)
-- 표와 읽기 정책은 이미 있다(004·005): 본인 신고와 스태프만 읽는다(reports_read). 여기서는 쓰는 길을 하나로 좁힌다.
-- 005·009로는 로그인 사용자가 표에 직접 몇 건이든, 아무 대상·길이로 넣을 수 있었다 → 직접 쓰기를 거두고 report_scene()으로만 넣는다.
--   본인 이름으로만(auth.uid()), 게시된 장면만, 글 300자까지, 같은 장면은 한 사람 한 번, 하루(서울 날짜) 20건까지.
-- 025·026에 의존하지 않는다. 적용 전 DB에서는 함수가 없어 앱의 신고만 실패 안내로 끝난다(학습 흐름 그대로).
-- 이미 겹치는 행이나 300자가 넘는 행이 있으면 적용이 실패하고 아무것도 바뀌지 않는다(앱은 이 표에 쓴 적이 없다).

alter table public.content_reports
  add constraint content_reports_reason_length check (char_length(reason) <= 300),
  add constraint content_reports_once unique (user_id, target_type, target_id);

revoke insert, update, delete on public.content_reports from authenticated;

-- 'saved' 저장함 · 'duplicate' 이미 신고한 장면 · 'limit' 오늘 한도를 넘음
-- 오류: 로그인 없음 42501, 글이 너무 김 22023, 볼 수 있는 게시 장면이 아님 P0002
create function public.report_scene(p_scene_id uuid, p_reason text default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_reason text := nullif(btrim(p_reason, E' \t\r\n'), '');
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if char_length(v_reason) > 300 then
    raise exception '신고 내용은 300자까지입니다' using errcode = '22023';
  end if;
  -- scenes_read(005)의 학습자 조건과 같다
  if not exists (
    select 1 from public.scenes sc
    join public.scenarios s on s.id = sc.scenario_id
    join public.events e on e.id = s.event_id
    where sc.id = p_scene_id and sc.status = 'published' and s.status = 'published' and e.status = 'published'
  ) then
    raise exception '장면을 찾을 수 없습니다' using errcode = 'P0002';
  end if;

  -- 같은 사람의 동시 요청을 차례로 처리해 하루 한도를 넘지 않게 한다
  perform pg_advisory_xact_lock(hashtextextended('content_report:' || v_uid::text, 0));
  if exists (
    select 1 from public.content_reports r
    where r.user_id = v_uid and r.target_type = 'scene' and r.target_id = p_scene_id
  ) then
    return 'duplicate';
  end if;
  if (
    select count(*) from public.content_reports r
    where r.user_id = v_uid
      and (r.created_at at time zone 'Asia/Seoul')::date = (now() at time zone 'Asia/Seoul')::date
  ) >= 20 then
    return 'limit';
  end if;
  insert into public.content_reports (user_id, target_type, target_id, reason)
  values (v_uid, 'scene', p_scene_id, v_reason);
  return 'saved';
end $$;

revoke execute on function public.report_scene(uuid, text) from public, anon;
grant execute on function public.report_scene(uuid, text) to authenticated;
