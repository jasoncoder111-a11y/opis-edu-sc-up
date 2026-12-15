-- 관리자용 사용자 목록(이메일 포함) 테스트 (T6.6, 마이그레이션 20261212000018). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 관리자만 admin_list_users로 이메일을 보고, 검수자·학습자·비로그인은 거절되며, 정해진 다섯 열만 나온다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '사용자 목록 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;

insert into public.invitations (email, role) values
  ('boss@list.test', 'admin'),
  ('rev@list.test', 'reviewer'),
  ('learner@list.test', 'learner');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000003a1', 'boss@list.test'),
  ('00000000-0000-0000-0000-0000000003a2', 'rev@list.test'),
  ('00000000-0000-0000-0000-0000000003a3', 'learner@list.test');

-- 돌려주는 열은 id·email·display_name·role·created_at 다섯 개뿐이다
select pg_temp.assert(
  (select pg_get_function_result('public.admin_list_users()'::regprocedure))
    = 'TABLE(id uuid, email text, display_name text, role text, created_at timestamp with time zone)',
  '돌려주는 열은 다섯 개로 고정');

-- 관리자: 가입한 사용자 모두와 이메일을 본다 ----------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000003a1');
select pg_temp.assert(
  (select count(*) from public.admin_list_users()) = (select count(*) from public.profiles),
  '관리자는 가입한 사용자를 모두 본다');
select pg_temp.assert(
  (select email from public.admin_list_users() where id = '00000000-0000-0000-0000-0000000003a3') = 'learner@list.test',
  '관리자는 학습자 이메일을 본다');
select pg_temp.assert(
  (select role from public.admin_list_users() where email = 'rev@list.test') = 'reviewer',
  '이메일과 역할이 같은 사람 것으로 묶인다');
select pg_temp.assert(
  (select role from public.admin_list_users() where email = 'boss@list.test') = 'admin',
  '관리자 본인도 목록에 있다');
-- auth.users 표 자체는 관리자도 직접 못 읽는다 (함수로만)
do $$ begin
  perform 1 from auth.users;
  raise exception '사용자 목록 테스트 실패: auth.users를 직접 읽으면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- 검수자: 거절 ---------------------------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000003a2');
do $$ begin
  perform 1 from public.admin_list_users();
  raise exception '사용자 목록 테스트 실패: 검수자가 목록을 보면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- 학습자: 거절 ---------------------------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000003a3');
do $$ begin
  perform 1 from public.admin_list_users();
  raise exception '사용자 목록 테스트 실패: 학습자가 목록을 보면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- 비로그인: 함수 실행 권한이 없다 --------------------------------------
set local role anon;
select pg_temp.login('');
do $$ begin
  perform 1 from public.admin_list_users();
  raise exception '사용자 목록 테스트 실패: 비로그인이 목록을 보면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

rollback;
\o
\echo '사용자 목록 테스트 통과'
