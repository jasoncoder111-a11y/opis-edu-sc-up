-- AI 프로필·Vault 키 테스트 (T6.4, 마이그레이션 20261212000024). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 관리자만 프로필을 읽고 쓰며 키를 넣는다. 학습자·검수자·비로그인은 프로필·키 함수·Vault에 닿지 못한다.
--       로그인 사용자(관리자 포함)는 키를 읽는 함수를 부를 수 없고, vault_secret_id를 직접 쓸 수 없다. service_role만 키를 읽는다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception 'AI 프로필 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;

insert into public.invitations (email, role) values
  ('boss@aiprof.test', 'admin'),
  ('rev@aiprof.test', 'reviewer'),
  ('learner@aiprof.test', 'learner');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000008a1', 'boss@aiprof.test'),
  ('00000000-0000-0000-0000-0000000008a2', 'rev@aiprof.test'),
  ('00000000-0000-0000-0000-0000000008a3', 'learner@aiprof.test');

-- 권한 표: 키 읽기 함수는 service_role만 --------------------------------
select pg_temp.assert(not has_function_privilege('authenticated', 'public.ai_profile_key(uuid)', 'execute'), '로그인 사용자는 키 읽기 함수 실행 불가');
select pg_temp.assert(not has_function_privilege('anon', 'public.ai_profile_key(uuid)', 'execute'), '비로그인은 키 읽기 함수 실행 불가');
select pg_temp.assert(has_function_privilege('service_role', 'public.ai_profile_key(uuid)', 'execute'), 'service_role은 키 읽기 함수 실행');
select pg_temp.assert(not has_function_privilege('anon', 'public.set_ai_profile_key(uuid, text)', 'execute'), '비로그인은 키 넣기 함수 실행 불가');
select pg_temp.assert(
  (select prorettype = 'void'::regtype from pg_proc where oid = 'public.set_ai_profile_key(uuid, text)'::regprocedure),
  '키 넣기 함수는 아무 값도 돌려주지 않는다');
select pg_temp.assert(not has_column_privilege('authenticated', 'public.ai_profiles', 'vault_secret_id', 'update'), 'vault_secret_id 직접 갱신 불가');
select pg_temp.assert(not has_column_privilege('authenticated', 'public.ai_profiles', 'vault_secret_id', 'insert'), 'vault_secret_id 직접 넣기 불가');
select pg_temp.assert(not has_schema_privilege('authenticated', 'vault', 'usage'), '로그인 사용자는 Vault 스키마 사용 불가');
select pg_temp.assert(not has_schema_privilege('anon', 'vault', 'usage'), '비로그인은 Vault 스키마 사용 불가');

-- 관리자: 프로필 만들기·고치기·키 넣기 ---------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000008a1');
insert into public.ai_profiles (name, provider_type, base_url, model, purpose, priority)
  values ('시험 외부', 'external', 'https://openrouter.ai/api/v1', 'test/model:free', array['generate', 'rag'], 10);
select pg_temp.assert((select count(*) from public.ai_profiles where name = '시험 외부') = 1, '관리자는 프로필을 만들고 읽는다');
update public.ai_profiles set enabled = false, priority = 20 where name = '시험 외부';
select pg_temp.assert((select not enabled and priority = 20 from public.ai_profiles where name = '시험 외부'), '관리자는 프로필을 고친다(끄기)');

-- vault_secret_id 직접 쓰기는 거절 (다른 비밀 id를 끼워 넣지 못하게)
do $$ begin
  update public.ai_profiles set vault_secret_id = gen_random_uuid() where name = '시험 외부';
  raise exception 'AI 프로필 테스트 실패: 관리자도 vault_secret_id를 직접 바꾸면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.ai_profiles (name, provider_type, base_url, model, purpose, vault_secret_id)
    values ('끼워넣기', 'external', 'https://x.test/v1', 'm', array['rag'], gen_random_uuid());
  raise exception 'AI 프로필 테스트 실패: 관리자도 vault_secret_id를 넣으면 안 된다';
exception when insufficient_privilege then null; end $$;

select public.set_ai_profile_key((select id from public.ai_profiles where name = '시험 외부'), 'sk-test-first-1234');
select pg_temp.assert((select vault_secret_id is not null from public.ai_profiles where name = '시험 외부'), '키를 넣으면 비밀 id가 생긴다');
-- 관리자도 키를 읽지 못한다: 키 읽기 함수·Vault 모두 거절
do $$ begin
  perform public.ai_profile_key((select id from public.ai_profiles where name = '시험 외부'));
  raise exception 'AI 프로필 테스트 실패: 관리자가 키를 읽으면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform 1 from vault.decrypted_secrets;
  raise exception 'AI 프로필 테스트 실패: 관리자가 Vault를 직접 읽으면 안 된다';
exception when insufficient_privilege then null; end $$;
-- 표 어느 열에도 키가 없다
select pg_temp.assert(
  (select position('sk-test-first-1234' in row_to_json(p)::text) = 0 from public.ai_profiles p where name = '시험 외부'),
  '프로필 행에 키 값이 없다');
-- 잘못된 키·없는 프로필
do $$ begin
  perform public.set_ai_profile_key((select id from public.ai_profiles where name = '시험 외부'), '   ');
  raise exception 'AI 프로필 테스트 실패: 빈 키는 거절';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.set_ai_profile_key((select id from public.ai_profiles where name = '시험 외부'), 'sk with space');
  raise exception 'AI 프로필 테스트 실패: 공백이 든 키는 거절';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.set_ai_profile_key('00000000-0000-0000-0000-0000000008ff', 'sk-x');
  raise exception 'AI 프로필 테스트 실패: 없는 프로필은 오류';
exception when no_data_found then null; end $$;
-- 키 바꾸기: 같은 비밀을 갱신한다
select public.set_ai_profile_key((select id from public.ai_profiles where name = '시험 외부'), 'sk-test-second-5678');
reset role;
select pg_temp.assert((select count(*) from vault.secrets) = 1, '키를 바꿔도 비밀은 하나');
select pg_temp.assert(
  (select secret from vault.secrets s join public.ai_profiles p on p.vault_secret_id = s.id where p.name = '시험 외부') = 'sk-test-second-5678',
  '키를 바꾸면 Vault 비밀이 새 값');

-- service_role: 키를 읽는다 (표 권한 없이 함수만으로) ---------------------
select set_config('aitest.pid', (select id::text from public.ai_profiles where name = '시험 외부'), true);
set local role service_role;
select pg_temp.assert(
  public.ai_profile_key(current_setting('aitest.pid')::uuid) = 'sk-test-second-5678',
  'service_role은 키를 읽는다');
select pg_temp.assert(public.ai_profile_key('00000000-0000-0000-0000-0000000008ff') is null, '없는 프로필의 키는 null');
reset role;

-- 검수자·학습자: 프로필도 키 함수도 못 쓴다 -----------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000008a2');
select pg_temp.assert((select count(*) from public.ai_profiles) = 0, '검수자는 프로필을 못 본다');
update public.ai_profiles set base_url = 'https://evil.test/v1';
do $$ begin
  perform public.set_ai_profile_key((select id from public.ai_profiles limit 1), 'sk-evil');
  raise exception 'AI 프로필 테스트 실패: 검수자가 키를 넣으면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.ai_profile_key('00000000-0000-0000-0000-0000000008ff');
  raise exception 'AI 프로필 테스트 실패: 검수자가 키 읽기 함수를 부르면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.ai_profiles (name, provider_type, base_url, model, purpose) values ('검수자', 'external', 'https://x.test', 'm', array['rag']);
  raise exception 'AI 프로필 테스트 실패: 검수자가 프로필을 만들면 안 된다';
exception when insufficient_privilege then null; end $$;

select pg_temp.login('00000000-0000-0000-0000-0000000008a3');
select pg_temp.assert((select count(*) from public.ai_profiles) = 0, '학습자는 프로필을 못 본다');
delete from public.ai_profiles;
do $$ begin
  perform public.ai_profile_key('00000000-0000-0000-0000-0000000008ff');
  raise exception 'AI 프로필 테스트 실패: 학습자가 키 읽기 함수를 부르면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform 1 from vault.secrets;
  raise exception 'AI 프로필 테스트 실패: 학습자가 Vault를 읽으면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;
select pg_temp.assert((select base_url from public.ai_profiles where name = '시험 외부') = 'https://openrouter.ai/api/v1', '검수자 갱신은 RLS로 무시');
select pg_temp.assert((select count(*) from public.ai_profiles where name = '시험 외부') = 1, '학습자 삭제는 RLS로 무시');

-- 비로그인 --------------------------------------------------------------
set local role anon;
select pg_temp.login('');
do $$ begin
  perform public.set_ai_profile_key('00000000-0000-0000-0000-0000000008ff', 'sk-x');
  raise exception 'AI 프로필 테스트 실패: 비로그인이 키를 넣으면 안 된다';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform 1 from public.ai_profiles;
  raise exception 'AI 프로필 테스트 실패: 비로그인이 프로필 표를 읽으면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

-- 관리자가 프로필을 지우면 키도 Vault에서 지운다 -------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000008a1');
delete from public.ai_profiles where name = '시험 외부';
reset role;
select pg_temp.assert((select count(*) from vault.secrets) = 0, '프로필을 지우면 키도 지워진다');

rollback;
\o
\echo 'AI 프로필 테스트 통과'
