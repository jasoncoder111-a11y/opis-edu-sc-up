-- 노형·발전소 선택 열 테스트 (T3.16, 마이그레이션 20261212000025). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 본인 행 두 열은 쓰고 남의 행은 못 쓴다, 두 열은 함께 비거나 함께 찬다, 키 글자 제한, role·team_id는 계속 막힌다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '노형 선택 테스트 실패: %', msg; end if; end $$;

insert into public.allowed_email_domains (domain) values ('focus.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000009a1', 'a1@focus.test'),
  ('00000000-0000-0000-0000-0000000009a2', 'a2@focus.test');
insert into public.teams (id, name) values ('90000000-0000-0000-0000-00000000000a', '발전운영');

select pg_temp.assert((select bool_and(plant_focus_kind is null and plant_focus_key is null) from public.profiles),
  '기본은 선택 안 함(둘 다 null)');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000009a1', true);

-- 본인 행: 노형 → 발전소(호기 묶음 키 포함) → 선택 안 함
update public.profiles set plant_focus_kind = 'reactor', plant_focus_key = 'opr1000' where id = auth.uid();
select pg_temp.assert((select plant_focus_key from public.profiles where id = auth.uid()) = 'opr1000', '본인 노형을 쓴다');
update public.profiles set plant_focus_kind = 'plant', plant_focus_key = 'kori-1:고리3호기,고리4호기' where id = auth.uid();
select pg_temp.assert((select plant_focus_kind from public.profiles where id = auth.uid()) = 'plant', '본인 발전소(호기 묶음 키)를 쓴다');
update public.profiles set plant_focus_kind = null, plant_focus_key = null where id = auth.uid();
select pg_temp.assert((select plant_focus_kind is null from public.profiles where id = auth.uid()), '선택 안 함으로 되돌린다');
-- job_mode와 함께 한 번에 쓴다 (앱 저장 경로)
update public.profiles set job_mode = 'operator', plant_focus_kind = 'plant', plant_focus_key = 'hanbit-2' where id = auth.uid();
select pg_temp.assert((select job_mode = 'operator' and plant_focus_key = 'hanbit-2' from public.profiles where id = auth.uid()),
  'job_mode와 함께 쓴다');

-- 기존 학습자 열(display_name·league_opt_in)도 여전히 쓴다 (열 권한을 다시 줄 때 빠지지 않았는지)
update public.profiles set display_name = '김노형' where id = auth.uid();
select pg_temp.assert((select display_name from public.profiles where id = auth.uid()) = '김노형', '본인 표시 이름을 쓴다');
update public.profiles set league_opt_in = true where id = auth.uid();
select pg_temp.assert((select league_opt_in from public.profiles where id = auth.uid()), '본인 이름 공개를 쓴다');

-- 남의 행은 못 쓴다 (RLS: 0행)
do $$
declare n int;
begin
  update public.profiles set plant_focus_kind = 'reactor', plant_focus_key = 'wh' where id = '00000000-0000-0000-0000-0000000009a2';
  get diagnostics n = row_count;
  if n <> 0 then raise exception '노형 선택 테스트 실패: 남의 선택을 바꾸면 안 된다'; end if;
end $$;

-- 한쪽만 채우면 거절
do $$ begin
  update public.profiles set plant_focus_kind = 'reactor', plant_focus_key = null where id = auth.uid();
  raise exception '노형 선택 테스트 실패: 종류만 있고 키가 없으면 거절해야 한다';
exception when check_violation then null; end $$;
do $$ begin
  update public.profiles set plant_focus_kind = null, plant_focus_key = 'wh' where id = auth.uid();
  raise exception '노형 선택 테스트 실패: 키만 있고 종류가 없으면 거절해야 한다';
exception when check_violation then null; end $$;

-- 모르는 종류·이상한 키 글자·너무 긴 키는 거절
do $$ begin
  update public.profiles set plant_focus_kind = 'unit', plant_focus_key = 'wh' where id = auth.uid();
  raise exception '노형 선택 테스트 실패: 모르는 종류는 거절해야 한다';
exception when check_violation then null; end $$;
do $$ begin
  update public.profiles set plant_focus_kind = 'reactor', plant_focus_key = 'WH; drop' where id = auth.uid();
  raise exception '노형 선택 테스트 실패: 대문자·공백·기호 키는 거절해야 한다';
exception when check_violation then null; end $$;
do $$ begin
  update public.profiles set plant_focus_kind = 'reactor', plant_focus_key = '' where id = auth.uid();
  raise exception '노형 선택 테스트 실패: 빈 키는 거절해야 한다';
exception when check_violation then null; end $$;
do $$ begin
  update public.profiles set plant_focus_kind = 'plant', plant_focus_key = repeat('a', 81) where id = auth.uid();
  raise exception '노형 선택 테스트 실패: 80자 넘는 키는 거절해야 한다';
exception when check_violation then null; end $$;

-- role·team_id는 여전히 못 쓴다 (열 권한)
do $$ begin
  update public.profiles set role = 'admin' where id = auth.uid();
  raise exception '노형 선택 테스트 실패: 학습자가 역할을 바꾸면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  update public.profiles set team_id = '90000000-0000-0000-0000-00000000000a' where id = auth.uid();
  raise exception '노형 선택 테스트 실패: 학습자가 소속을 바꾸면 안 된다';
exception when insufficient_privilege then null; end $$;

-- 비로그인은 쓰지 못한다
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
declare n int;
begin
  update public.profiles set plant_focus_kind = 'reactor', plant_focus_key = 'wh';
  get diagnostics n = row_count;
  if n <> 0 then raise exception '노형 선택 테스트 실패: 비로그인은 쓰면 안 된다'; end if;
exception when insufficient_privilege then null;
end $$;

rollback;
