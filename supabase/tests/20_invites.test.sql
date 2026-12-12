-- 초대·허용 도메인 가입 제한 테스트 (T1.7, T6.6). 실패하면 예외로 중단된다. 실행: npm run db:test
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '초대 테스트 실패: %', msg; end if; end $$;

-- 허용 도메인 표는 비어 있게 시작한다 (도메인은 담당자가 정함)
select pg_temp.assert((select count(*) from public.allowed_email_domains) = 0, '허용 도메인은 처음에 비어 있다');

-- 초대받지 않은 메일은 계정이 만들어지지 않는다 ------------------
do $$ begin
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'stranger@outside.test');
  raise exception '초대 테스트 실패: 초대받지 않은 메일로 가입되면 안 된다';
exception when raise_exception then
  if sqlerrm like '초대 테스트 실패%' then raise; end if;
end $$;
do $$ begin
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f2', null);
  raise exception '초대 테스트 실패: 메일 없는 계정이 만들어지면 안 된다';
exception when raise_exception then
  if sqlerrm like '초대 테스트 실패%' then raise; end if;
end $$;
select pg_temp.assert((select count(*) from auth.users) = 0, '막힌 가입은 행을 남기지 않는다');
select pg_temp.assert((select count(*) from public.profiles) = 0, '막힌 가입은 프로필을 남기지 않는다');

-- 초대 메일은 소문자만 저장한다
do $$ begin
  insert into public.invitations (email) values ('Upper@corp.test');
  raise exception '초대 테스트 실패: 대문자 메일이 저장되면 안 된다';
exception when check_violation then null; end $$;
do $$ begin
  insert into public.allowed_email_domains (domain) values ('Corp.Test');
  raise exception '초대 테스트 실패: 대문자 도메인이 저장되면 안 된다';
exception when check_violation then null; end $$;

-- 초대받은 메일은 초대한 역할로 가입된다 -------------------------
insert into public.invitations (email, role) values
  ('boss@corp.test', 'admin'),
  ('rev@corp.test', 'reviewer'),
  ('mixed@corp.test', 'learner'),
  ('pending@corp.test', 'learner');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'boss@corp.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'rev@corp.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'Mixed@Corp.Test');
select pg_temp.assert((select role from public.profiles where id = '00000000-0000-0000-0000-0000000000a1') = 'admin', '초대 역할 admin');
select pg_temp.assert((select role from public.profiles where id = '00000000-0000-0000-0000-0000000000a2') = 'reviewer', '초대 역할 reviewer');
select pg_temp.assert((select role from public.profiles where id = '00000000-0000-0000-0000-0000000000a3') = 'learner', '대소문자가 달라도 초대를 찾는다');
select pg_temp.assert((select count(*) from public.invitations where accepted_at is not null) = 3, '가입하면 초대가 수락 처리된다');
select pg_temp.assert((select accepted_at from public.invitations where email = 'pending@corp.test') is null, '가입 전 초대는 대기');

-- 허용 도메인 메일은 learner로 가입된다 (하위 도메인은 따로 허용해야 함)
insert into public.allowed_email_domains (domain) values ('plant.test');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a4', 'worker@plant.test');
select pg_temp.assert((select role from public.profiles where id = '00000000-0000-0000-0000-0000000000a4') = 'learner', '허용 도메인은 learner');
do $$ begin
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f3', 'x@sub.plant.test');
  raise exception '초대 테스트 실패: 하위 도메인은 허용 목록에 없으면 막혀야 한다';
exception when raise_exception then
  if sqlerrm like '초대 테스트 실패%' then raise; end if;
end $$;

-- 이미 있는 계정은 초대가 지워져도 그대로 쓴다 (INSERT 때만 검사)
delete from public.invitations where email = 'rev@corp.test';
update auth.users set email = 'rev@corp.test' where id = '00000000-0000-0000-0000-0000000000a2';
select pg_temp.assert((select count(*) from public.profiles where id = '00000000-0000-0000-0000-0000000000a2') = 1, '기존 계정은 영향 없음');

-- learner·reviewer: 초대·도메인 표를 못 보고 못 쓴다 --------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a4', true);
select pg_temp.assert((select count(*) from public.invitations) = 0, 'learner는 초대를 못 본다');
select pg_temp.assert((select count(*) from public.allowed_email_domains) = 0, 'learner는 허용 도메인을 못 본다');
do $$ begin
  insert into public.invitations (email) values ('friend@outside.test');
  raise exception '초대 테스트 실패: learner가 초대하면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.allowed_email_domains (domain) values ('outside.test');
  raise exception '초대 테스트 실패: learner가 도메인을 열면 안 된다';
exception when insufficient_privilege then null; end $$;
update public.invitations set role = 'admin' where email = 'pending@corp.test';
delete from public.invitations;
delete from public.allowed_email_domains;
reset role;
select pg_temp.assert((select role from public.invitations where email = 'pending@corp.test') = 'learner', 'learner는 초대 역할을 못 바꾼다');
select pg_temp.assert((select count(*) from public.invitations) = 3, 'learner는 초대를 못 지운다');
select pg_temp.assert((select count(*) from public.allowed_email_domains) = 1, 'learner는 도메인을 못 지운다');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
select pg_temp.assert((select count(*) from public.invitations) = 0, 'reviewer는 초대를 못 본다');
do $$ begin
  insert into public.invitations (email) values ('friend2@outside.test');
  raise exception '초대 테스트 실패: reviewer가 초대하면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- admin: 읽기·초대·역할 변경·삭제, 도메인 추가·삭제 ---------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
select pg_temp.assert((select count(*) from public.invitations) = 3, 'admin은 초대를 모두 본다');
insert into public.invitations (email, role) values ('new@corp.test', 'reviewer');
select pg_temp.assert(
  (select invited_by from public.invitations where email = 'new@corp.test') = '00000000-0000-0000-0000-0000000000a1',
  '초대한 사람이 기록된다');
update public.invitations set role = 'learner' where email = 'new@corp.test';
select pg_temp.assert((select role from public.invitations where email = 'new@corp.test') = 'learner', 'admin은 초대 역할을 바꾼다');
delete from public.invitations where email = 'new@corp.test';
select pg_temp.assert((select count(*) from public.invitations where email = 'new@corp.test') = 0, 'admin은 초대를 지운다');
insert into public.allowed_email_domains (domain) values ('khnp.test');
select pg_temp.assert((select count(*) from public.allowed_email_domains) = 2, 'admin은 도메인을 추가한다');
delete from public.allowed_email_domains where domain = 'khnp.test';
select pg_temp.assert((select count(*) from public.allowed_email_domains) = 1, 'admin은 도메인을 지운다');
reset role;

-- anon: 권한 없음 ----------------------------------------------------
set local role anon;
do $$ begin
  perform count(*) from public.invitations;
  raise exception '초대 테스트 실패: anon은 초대 표에 권한이 없어야 한다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform count(*) from public.allowed_email_domains;
  raise exception '초대 테스트 실패: anon은 허용 도메인 표에 권한이 없어야 한다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.invitations (email) values ('anon@outside.test');
  raise exception '초대 테스트 실패: anon이 초대하면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

rollback;
\o
\echo '초대·가입 제한 테스트 통과'
