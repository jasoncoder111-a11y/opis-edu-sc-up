-- 하루 한 번 알림 테스트 (T5.7, 마이그레이션 20261212000033). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 기본 꺼짐, 본인 행만, 보낸 날은 학습자가 못 씀, 하루(서울) 한 번, 고른 시에만, 보내기 함수는 서비스 롤만.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '알림 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;

insert into public.allowed_email_domains (domain) values ('push.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000005a1', 'p1@push.test'),   -- 켬, 8시
  ('00000000-0000-0000-0000-0000000005a2', 'p2@push.test'),   -- 켬, 21시
  ('00000000-0000-0000-0000-0000000005a3', 'p3@push.test');   -- 설정 없음 (기본 꺼짐)
update public.profiles set job_mode = 'maintenance' where id = '00000000-0000-0000-0000-0000000005a1';

-- 학습자 -------------------------------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000005a1');
select public.save_push_subscription('https://fcm.googleapis.com/fcm/send/p1-phone', 'k1', 'a1', 8);
select public.save_push_subscription('https://updates.push.services.mozilla.com/wpush/v2/p1-pc', 'k2', 'a2', 8);
select pg_temp.assert((select enabled and send_hour = 8 and last_sent_on is null from public.notification_settings), '켜면 설정 1행');
select pg_temp.assert((select count(*) from public.push_subscriptions) = 2, '본인 기기 2개');
-- 보낸 날은 학습자가 못 쓴다 (열 권한)
do $$ begin
  update public.notification_settings set last_sent_on = '2099-01-01' where user_id = auth.uid();
  raise exception '알림 테스트 실패: 학습자가 보낸 날을 쓰면 안 된다';
exception when insufficient_privilege then null; end $$;
-- 구독은 함수로만 저장한다 (직접 insert 없음)
do $$ begin
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
    values ('https://fcm.googleapis.com/fcm/send/direct', auth.uid(), 'k', 'a');
  raise exception '알림 테스트 실패: 구독을 직접 넣으면 안 된다';
exception when insufficient_privilege then null; end $$;
-- 보내기 함수는 못 부른다
do $$ begin
  perform public.claim_daily_push('2026-12-18', 8);
  raise exception '알림 테스트 실패: 학습자가 보내기 함수를 부르면 안 된다';
exception when insufficient_privilege then null; end $$;
-- 잘못된 시·주소
do $$ begin
  perform public.save_push_subscription('https://fcm.googleapis.com/fcm/send/x', 'k', 'a', 24);
  raise exception '알림 테스트 실패: 24시는 안 된다';
exception when invalid_parameter_value then null; end $$;
-- 알려진 푸시 서비스 주소만 (서버가 아무 주소로나 요청을 보내지 않게)
do $$
declare u text;
begin
  foreach u in array array[
    'http://fcm.googleapis.com/fcm/send/x',
    'https://evil.example/x',
    'https://fcm.googleapis.com.evil.com/x',
    'https://evilfcm.googleapis.com/x',
    'https://evilpush.apple.com/x',
    'https://.push.apple.com/x',
    'https://fcm.googleapis.com@evil.com/x',
    'https://fcm.googleapis.com:8443/x',
    'https://FCM.googleapis.com/x',
    'https://fcm.googleapis.com'] loop
    begin
      perform public.save_push_subscription(u, 'k', 'a', 8);
      raise exception '알림 테스트 실패: 받으면 안 되는 주소 %', u;
    exception when invalid_parameter_value then null;
    end;
  end loop;
end $$;

select pg_temp.login('00000000-0000-0000-0000-0000000005a2');
select pg_temp.assert((select count(*) from public.notification_settings) = 0, '남의 설정은 안 보인다');
select pg_temp.assert((select count(*) from public.push_subscriptions) = 0, '남의 구독은 안 보인다');
delete from public.push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/p1-phone';  -- RLS: 0행
update public.notification_settings set enabled = false where user_id = '00000000-0000-0000-0000-0000000005a1';  -- RLS: 0행
select public.save_push_subscription('https://web.push.apple.com/p2', 'k3', 'a3', 21);

select pg_temp.login('00000000-0000-0000-0000-0000000005a3');
select pg_temp.assert((select count(*) from public.notification_settings) = 0, '켜기 전에는 설정 없음 (기본 꺼짐)');

-- 비로그인은 아무것도 못 본다
reset role;
set local role anon;
do $$ begin
  perform 1 from public.notification_settings;
  raise exception '알림 테스트 실패: 비로그인이 설정을 읽으면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

select pg_temp.assert((select count(*) from public.push_subscriptions where user_id = '00000000-0000-0000-0000-0000000005a1') = 2,
  '남이 지우려 한 구독은 그대로');
select pg_temp.assert((select enabled from public.notification_settings where user_id = '00000000-0000-0000-0000-0000000005a1'),
  '남이 끄려 한 설정은 그대로');

-- 보내기 (서비스 롤) ---------------------------------------------------
set local role service_role;
create temp table claimed on commit drop as select * from public.claim_daily_push('2026-12-18', 8);
select pg_temp.assert((select count(*) from claimed) = 2, '8시: p1의 기기 2개');
select pg_temp.assert((select bool_and(job_mode = 'maintenance') from claimed), '직무를 함께 돌려준다');
select pg_temp.assert((select count(*) from public.claim_daily_push('2026-12-18', 8)) = 0, '같은 날 두 번째 실행은 0건');
select pg_temp.assert((select count(*) from public.claim_daily_push('2026-12-18', 9)) = 0, '다른 시는 0건');
-- 만료된 구독 지우기
delete from public.push_subscriptions where endpoint = 'https://updates.push.services.mozilla.com/wpush/v2/p1-pc';
reset role;

select pg_temp.assert((select last_sent_on from public.notification_settings
  where user_id = '00000000-0000-0000-0000-0000000005a1') = '2026-12-18', '보낸 날 기록');

-- 같은 날 시각을 바꿔도 다시 보내지 않는다
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000005a1');
update public.notification_settings set send_hour = 21 where user_id = auth.uid();
reset role;
set local role service_role;
select pg_temp.assert((select count(*) from public.claim_daily_push('2026-12-18', 21)) = 1, '21시: p2만 (p1은 오늘 받음)');
select pg_temp.assert((select count(*) from public.claim_daily_push('2026-12-19', 21)) = 2,
  '다음 날 21시: p1(남은 기기 1) + p2');
reset role;

-- 끄면 보내지 않는다
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000005a2');
update public.notification_settings set enabled = false where user_id = auth.uid();
delete from public.push_subscriptions where user_id = auth.uid();
reset role;
set local role service_role;
select pg_temp.assert((select count(*) from public.claim_daily_push('2026-12-20', 21)) = 1, '끈 사람은 빠진다');
reset role;

-- 같은 브라우저를 다른 계정이 쓰면 구독을 옮긴다 (한 기기 = 한 계정)
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000005a3');
select public.save_push_subscription('https://fcm.googleapis.com/fcm/send/p1-phone', 'k9', 'a9', 7);
reset role;
select pg_temp.assert((select user_id from public.push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/p1-phone')
  = '00000000-0000-0000-0000-0000000005a3', '구독을 새 계정으로 옮긴다');

-- 한 사람 최대 5기기
set local role authenticated;
select public.save_push_subscription('https://wns2-par02p.notify.windows.com/w/?token=p3-' || g, 'k', 'a', 7) from generate_series(1, 7) g;
select pg_temp.assert((select count(*) from public.push_subscriptions) = 5, '기기는 최대 5개');
reset role;

rollback;
\o
\echo '알림 테스트 통과'
