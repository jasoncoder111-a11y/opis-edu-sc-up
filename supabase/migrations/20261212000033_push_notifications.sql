-- 하루 한 번 알림 (T5.7, 03_PRD F-GAM-10·F-USR-03, 04_TRD 4·5절)
-- 원칙: 본인이 켤 때만(기본 꺼짐), 하루(Asia/Seoul) 최대 1회, 받을 시각(정시 0~23)은 본인이 고른다.
--
-- notification_settings: 사용자 1행. 켜기·시각은 본인만 바꾼다. 마지막으로 보낸 날(last_sent_on)은 학습자가 못 쓴다.
-- push_subscriptions: 기기(브라우저) 구독. 본인 행만 읽기·지우기. 저장은 save_push_subscription()으로만
--   (같은 브라우저를 다른 계정이 쓰면 그 구독을 새 계정으로 옮겨야 하는데, RLS로는 남의 행을 볼 수 없어서).
-- 보내기: 서버 라우트 /api/push/send(서비스 롤)가 claim_daily_push(오늘, 지금 시)를 부른다.
--   이 함수가 보낼 사람의 last_sent_on을 먼저 오늘로 바꾸고(원자적, 잠긴 행은 건너뜀) 그 사람들의 구독을 돌려준다.
--   그래서 같은 시에 두 번 실행돼도, 시각을 바꿔도 하루 한 번을 넘지 않는다. 보내다 실패하면 그날은 다시 보내지 않는다.
--   푸시 서비스가 404·410(구독 끝남)을 주면 라우트가 그 구독을 지운다.

-- 1) 설정 -------------------------------------------------------------
create table public.notification_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  enabled boolean not null default false,
  send_hour smallint not null default 8 check (send_hour between 0 and 23),
  last_sent_on date,
  updated_at timestamptz not null default now()
);
create index notification_settings_due_idx on public.notification_settings (send_hour) where enabled;

alter table public.notification_settings enable row level security;
create policy notification_settings_read_own on public.notification_settings for select to authenticated
  using (user_id = (select auth.uid()));
create policy notification_settings_insert_own on public.notification_settings for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy notification_settings_update_own on public.notification_settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.notification_settings from public, anon, authenticated;
grant select on public.notification_settings to authenticated;
grant insert (user_id, enabled, send_hour), update (enabled, send_hour, updated_at) on public.notification_settings to authenticated;

-- 2) 기기 구독 ----------------------------------------------------------
create table public.push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://[^[:space:]]+$' and char_length(endpoint) <= 1024),
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null check (char_length(p256dh) between 1 and 200),
  auth text not null check (char_length(auth) between 1 and 100),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_read_own on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy push_subscriptions_delete_own on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.push_subscriptions from public, anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
-- 서버 라우트(서비스 롤): 만료된 구독(404·410) 지우기
grant select, delete on public.push_subscriptions to service_role;

-- 3) 켜기: 이 기기 구독 저장 + 설정 켜기 (본인만) -------------------------
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_hour int)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_host text;
begin
  if v_uid is null then
    raise exception '로그인이 필요해요' using errcode = '42501';
  end if;
  -- 알려진 푸시 서비스 주소만 (앱 domain/notification.ts isKnownPushEndpoint와 같은 목록). 서버가 아무 주소로나 보내지 않게 한다.
  -- 겉모양: https://<소문자 호스트>/<경로> — 사용자 정보(@)·포트(:)가 끼면 여기서 걸린다
  v_host := substring(p_endpoint from '^https://([a-z0-9.-]+)/');
  if v_host is null or char_length(p_endpoint) > 1024 or not (
       v_host in ('fcm.googleapis.com', 'updates.push.services.mozilla.com')
       or v_host like '%_.push.apple.com'
       or v_host like '%_.notify.windows.com') then
    raise exception '알 수 없는 푸시 서비스 주소' using errcode = '22023';
  end if;
  if p_hour is null or p_hour not between 0 and 23 then
    raise exception '알림 시각은 0~23시' using errcode = '22023';
  end if;
  -- 같은 브라우저를 다른 계정이 쓰던 구독이면 지금 계정으로 옮긴다 (한 기기 = 한 계정)
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, v_uid, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,
    auth = excluded.auth, created_at = now();
  -- 한 사람 최대 5기기 (오래된 것부터 지운다)
  delete from public.push_subscriptions p
  where p.user_id = v_uid
    and p.endpoint not in (
      select q.endpoint from public.push_subscriptions q where q.user_id = v_uid order by q.created_at desc limit 5);
  insert into public.notification_settings (user_id, enabled, send_hour)
  values (v_uid, true, p_hour)
  on conflict (user_id) do update set enabled = true, send_hour = excluded.send_hour, updated_at = now();
end $$;
revoke execute on function public.save_push_subscription(text, text, text, int) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, int) to authenticated;

-- 4) 보내기: 지금 시에 받을 사람을 오늘 보낸 것으로 표시하고 구독을 돌려준다 (서비스 롤만) ----
--    한 번에 최대 p_limit명(기본 200, 최대 1000). 라우트가 0명이 될 때까지(또는 시간 예산까지) 되풀이해 부른다.
create function public.claim_daily_push(p_day date, p_hour int, p_limit int default 200)
returns table (user_id uuid, job_mode text, endpoint text, p256dh text, auth text)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_day is null or p_hour is null or p_hour not between 0 and 23 then
    raise exception '날짜·시가 필요해요' using errcode = '22023';
  end if;
  return query
  with due as (
    update public.notification_settings s
    set last_sent_on = p_day, updated_at = now()
    where s.user_id in (
        select n.user_id from public.notification_settings n
        where n.enabled and n.send_hour = p_hour
          and (n.last_sent_on is null or n.last_sent_on < p_day)
          and exists (select 1 from public.push_subscriptions x where x.user_id = n.user_id)
        order by n.user_id
        limit greatest(least(coalesce(p_limit, 200), 1000), 1)
        for update skip locked)
      -- 잠금을 기다린 뒤에도 다시 확인한다 (동시에 두 번 실행돼도 한 번만)
      and s.enabled and s.send_hour = p_hour
      and (s.last_sent_on is null or s.last_sent_on < p_day)
    returning s.user_id)
  select d.user_id, pr.job_mode, p.endpoint, p.p256dh, p.auth
  from due d
  join public.push_subscriptions p on p.user_id = d.user_id
  left join public.profiles pr on pr.id = d.user_id;
end $$;
revoke execute on function public.claim_daily_push(date, int, int) from public, anon, authenticated;
grant execute on function public.claim_daily_push(date, int, int) to service_role;
