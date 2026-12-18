-- 그림 캡션 열 테스트 (T2.10, 마이그레이션 20261212000035). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 열이 있다, 길이 상한, 학습자는 캡션을 못 쓰고 게시 그림의 캡션만 읽는다, 관리자는 고친다, 출처 1행을 남길 수 있다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '그림 캡션 테스트 실패: %', msg; end if; end $$;

insert into public.allowed_email_domains (domain) values ('caption.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000035a1', 'learner@caption.test'),
  ('00000000-0000-0000-0000-0000000035a2', 'admin@caption.test');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000035a2';

insert into public.figures (id, event_id, storage_path, status, qa_status, source_name)
  select '35000000-0000-0000-0000-000000000001', id, 'cap/draft.png', 'draft', 'pending', 'cap-draft.png'
  from public.events where status = 'published' limit 1;
insert into public.figures (id, event_id, storage_path, status, qa_status, source_name)
  select '35000000-0000-0000-0000-000000000002', id, 'cap/published.png', 'published', 'passed', 'cap-published.png'
  from public.events where status = 'published' limit 1;

select pg_temp.assert((select ai_captioned_at is null and ai_caption is null
  from public.figures where id = '35000000-0000-0000-0000-000000000001'), '기본은 캡션 없음');

-- 파이프라인(DB 소유자 연결)이 게시 전 그림에 쓰는 모양: 세 열 + 출처 1행
update public.figures set ai_caption = '주급수펌프 계통 개략도', ai_description = '펌프와 밸브가 선으로 이어진 계통 개략도',
  ai_captioned_at = now() where id = '35000000-0000-0000-0000-000000000001' and status <> 'published' and ai_captioned_at is null;
insert into public.ai_provenance (target_type, target_id, model, profile_name, purpose, models_used, source_refs, prompt_version)
  values ('figure', '35000000-0000-0000-0000-000000000001', 'vendor/vl:free', 'vision-primary', 'vision',
          array['vendor/vl:free'], '[{"document": "investigation", "page": 3}]', '{"figure_caption": "abc"}');
select pg_temp.assert((select ai_caption = '주급수펌프 계통 개략도' and ai_captioned_at is not null
  from public.figures where id = '35000000-0000-0000-0000-000000000001'), '캡션·대체 텍스트·시각을 쓴다');

-- 길이 상한·빈 글자는 거절
do $$ begin
  update public.figures set ai_caption = repeat('가', 61) where id = '35000000-0000-0000-0000-000000000001';
  raise exception '그림 캡션 테스트 실패: 61자 캡션은 거절해야 한다';
exception when check_violation then null; end $$;
do $$ begin
  update public.figures set ai_caption = '' where id = '35000000-0000-0000-0000-000000000001';
  raise exception '그림 캡션 테스트 실패: 빈 캡션은 거절해야 한다';
exception when check_violation then null; end $$;
do $$ begin
  update public.figures set ai_description = repeat('가', 201) where id = '35000000-0000-0000-0000-000000000001';
  raise exception '그림 캡션 테스트 실패: 201자 대체 텍스트는 거절해야 한다';
exception when check_violation then null; end $$;

update public.figures set ai_caption = '압력 변화 그래프', ai_description = '시간에 따른 압력 그래프',
  ai_captioned_at = now() where id = '35000000-0000-0000-0000-000000000002';

-- 학습자: 게시 그림의 캡션만 읽고, 어느 그림의 캡션도 못 쓴다 (RLS 0행)
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000035a1', true);
select pg_temp.assert((select count(*) from public.figures where id in
  ('35000000-0000-0000-0000-000000000001', '35000000-0000-0000-0000-000000000002')) = 1, '학습자는 게시 그림만 읽는다');
select pg_temp.assert((select ai_description from public.figures where id = '35000000-0000-0000-0000-000000000002')
  = '시간에 따른 압력 그래프', '학습자는 게시 그림의 대체 텍스트를 읽는다');
select pg_temp.assert((select count(*) from public.ai_provenance where target_type = 'figure') = 0,
  '학습자는 그림 출처 기록을 못 읽는다(스태프 전용)');
do $$
declare n int;
begin
  update public.figures set ai_caption = '바꿈' where id in
    ('35000000-0000-0000-0000-000000000001', '35000000-0000-0000-0000-000000000002');
  get diagnostics n = row_count;
  if n <> 0 then raise exception '그림 캡션 테스트 실패: 학습자가 캡션을 바꾸면 안 된다'; end if;
end $$;
reset role;
select pg_temp.assert((select ai_caption from public.figures where id = '35000000-0000-0000-0000-000000000002')
  = '압력 변화 그래프', '학습자 갱신 시도 뒤에도 캡션 그대로');

-- 관리자: 초안 그림의 캡션을 읽고 고친다 (기존 figures_admin_write), 출처를 읽는다
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000035a2', true);
select pg_temp.assert((select ai_caption from public.figures where id = '35000000-0000-0000-0000-000000000001')
  = '주급수펌프 계통 개략도', '관리자는 초안 그림 캡션을 읽는다');
select pg_temp.assert((select count(*) from public.ai_provenance where target_type = 'figure'
  and target_id = '35000000-0000-0000-0000-000000000001') = 1, '관리자는 그림 출처 기록을 읽는다');
update public.figures set ai_caption = '주급수 계통 개략도' where id = '35000000-0000-0000-0000-000000000001';
select pg_temp.assert((select ai_caption from public.figures where id = '35000000-0000-0000-0000-000000000001')
  = '주급수 계통 개략도', '관리자는 캡션을 고친다');
reset role;

-- 익명은 그림 표 권한이 없다 (009: anon에는 권한을 주지 않는다)
set local role anon;
do $$ begin
  perform ai_caption from public.figures;
  raise exception '그림 캡션 테스트 실패: anon은 그림 표를 못 읽어야 한다';
exception when insufficient_privilege then null;
end $$;
reset role;

rollback;
