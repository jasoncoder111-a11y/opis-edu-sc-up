-- 가입한 사용자의 역할 변경 테스트 (T6.6, 마이그레이션 20261212000016). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 관리자만 set_user_role로 역할을 바꾸고, 학습자·검수자·비로그인은 못 바꾸며, 마지막 관리자는 내릴 수 없다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '역할 변경 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;

insert into public.invitations (email, role) values
  ('boss@roles.test', 'admin'),
  ('rev@roles.test', 'reviewer'),
  ('learner@roles.test', 'learner');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000002a1', 'boss@roles.test'),
  ('00000000-0000-0000-0000-0000000002a2', 'rev@roles.test'),
  ('00000000-0000-0000-0000-0000000002a3', 'learner@roles.test');
select pg_temp.assert((select count(*) from public.profiles where role = 'admin') = 1, '관리자는 처음에 한 명');

-- 학습자: 역할 열도 함수도 못 쓴다 -----------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000002a3');
do $$ begin
  update public.profiles set role = 'admin' where id = auth.uid();
  raise exception '역할 변경 테스트 실패: 학습자가 역할 열을 직접 바꾸면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.set_user_role(auth.uid(), 'admin');
  raise exception '역할 변경 테스트 실패: 학습자가 자기 역할을 올리면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.set_user_role('00000000-0000-0000-0000-0000000002a1', 'learner');
  raise exception '역할 변경 테스트 실패: 학습자가 관리자를 내리면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;
select pg_temp.assert((select role from public.profiles where id = '00000000-0000-0000-0000-0000000002a3') = 'learner', '학습자 역할 그대로');
select pg_temp.assert((select role from public.profiles where id = '00000000-0000-0000-0000-0000000002a1') = 'admin', '관리자 역할 그대로');

-- 검수자: 함수를 못 쓴다 ---------------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000002a2');
do $$ begin
  update public.profiles set role = 'admin' where id = auth.uid();
  raise exception '역할 변경 테스트 실패: 검수자가 역할 열을 직접 바꾸면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.set_user_role(auth.uid(), 'admin');
  raise exception '역할 변경 테스트 실패: 검수자가 자기 역할을 올리면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.set_user_role('00000000-0000-0000-0000-0000000002a3', 'reviewer');
  raise exception '역할 변경 테스트 실패: 검수자가 남의 역할을 바꾸면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;
select pg_temp.assert((select role from public.profiles where id = '00000000-0000-0000-0000-0000000002a2') = 'reviewer', '검수자 역할 그대로');
select pg_temp.assert((select role from public.profiles where id = '00000000-0000-0000-0000-0000000002a3') = 'learner', '학습자 역할 그대로 (검수자 시도 뒤)');

-- 관리자: 사용자 목록을 보고 역할을 바꾼다 -----------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000002a1');
select pg_temp.assert((select count(*) from public.profiles) = 3, '관리자는 가입한 사용자를 모두 본다');
select public.set_user_role('00000000-0000-0000-0000-0000000002a3', 'reviewer');
select pg_temp.assert((select role from public.profiles where id = '00000000-0000-0000-0000-0000000002a3') = 'reviewer', '관리자가 학습자를 검수자로');
select public.set_user_role('00000000-0000-0000-0000-0000000002a3', 'learner');
select pg_temp.assert((select role from public.profiles where id = '00000000-0000-0000-0000-0000000002a3') = 'learner', '관리자가 검수자를 학습자로');
do $$ begin
  perform public.set_user_role('00000000-0000-0000-0000-0000000002a3', 'owner');
  raise exception '역할 변경 테스트 실패: 없는 역할이면 안 된다';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.set_user_role('00000000-0000-0000-0000-0000000002ff', 'reviewer');
  raise exception '역할 변경 테스트 실패: 없는 사용자면 오류여야 한다';
exception when no_data_found then null; end $$;

-- 마지막 관리자는 자기를 내릴 수 없다
do $$ begin
  perform public.set_user_role('00000000-0000-0000-0000-0000000002a1', 'reviewer');
  raise exception '역할 변경 테스트 실패: 마지막 관리자가 자기를 내리면 안 된다';
exception when object_not_in_prerequisite_state then null; end $$;
select pg_temp.assert((select role from public.profiles where id = '00000000-0000-0000-0000-0000000002a1') = 'admin', '마지막 관리자는 그대로');
-- 관리자에서 관리자로(변화 없음)는 괜찮다
select public.set_user_role('00000000-0000-0000-0000-0000000002a1', 'admin');

-- 관리자가 둘이면 한 명은 내려갈 수 있다 (자기 자신 포함)
select public.set_user_role('00000000-0000-0000-0000-0000000002a2', 'admin');
select pg_temp.assert((select count(*) from public.profiles where role = 'admin') = 2, '관리자 두 명');
select public.set_user_role('00000000-0000-0000-0000-0000000002a1', 'reviewer');
select pg_temp.assert((select role from public.profiles where id = '00000000-0000-0000-0000-0000000002a1') = 'reviewer', '다른 관리자가 있으면 자기를 내릴 수 있다');
-- 내려간 뒤에는 더 못 바꾼다
do $$ begin
  perform public.set_user_role('00000000-0000-0000-0000-0000000002a1', 'admin');
  raise exception '역할 변경 테스트 실패: 내려간 사람이 다시 올리면 안 된다';
exception when insufficient_privilege then null; end $$;

-- 남은 관리자도 마지막이므로 내릴 수 없다
select pg_temp.login('00000000-0000-0000-0000-0000000002a2');
do $$ begin
  perform public.set_user_role('00000000-0000-0000-0000-0000000002a2', 'learner');
  raise exception '역할 변경 테스트 실패: 남은 마지막 관리자도 내리면 안 된다';
exception when object_not_in_prerequisite_state then null; end $$;
reset role;
select pg_temp.assert((select count(*) from public.profiles where role = 'admin') = 1, '관리자는 항상 한 명 이상');

-- 비로그인: 함수 실행 권한이 없다 --------------------------------------
set local role anon;
select pg_temp.login('');
do $$ begin
  perform public.set_user_role('00000000-0000-0000-0000-0000000002a3', 'admin');
  raise exception '역할 변경 테스트 실패: 비로그인이 역할을 바꾸면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

rollback;
\o
\echo '역할 변경 테스트 통과'
