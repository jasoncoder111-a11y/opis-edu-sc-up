-- 웅찌 버킷 테스트 (T10.3, 마이그레이션 20261212000022). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 버킷은 비공개, 로그인 사용자는 mascot 객체만 읽고, 비로그인(anon)은 못 읽는다. 학습자는 올리거나 지우지 못한다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '웅찌 버킷 테스트 실패: %', msg; end if; end $$;

select pg_temp.assert((select public = false from storage.buckets where id = 'mascot'), 'mascot 버킷은 비공개');

insert into storage.buckets (id, name, public) values ('mascot-other-test', 'mascot-other-test', false);
insert into storage.objects (bucket_id, name) values ('mascot', 'po_01.webp'), ('mascot-other-test', 'x.webp');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000006a1', true);
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'mascot') = 1, '로그인 사용자는 mascot 객체를 읽는다');
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'mascot-other-test') = 0, 'mascot 정책은 다른 버킷을 열지 않는다');

-- 쓰기 정책 없음 → 행이 보여도 바꾸거나 지울 수 없다 (RLS가 0행으로 걸러 낸다)
do $$
declare n int;
begin
  update storage.objects set name = 'hacked.webp' where bucket_id = 'mascot';
  get diagnostics n = row_count;
  if n <> 0 then raise exception '웅찌 버킷 테스트 실패: 학습자는 mascot 객체를 바꾸지 못한다'; end if;
  delete from storage.objects where bucket_id = 'mascot';
  get diagnostics n = row_count;
  if n <> 0 then raise exception '웅찌 버킷 테스트 실패: 학습자는 mascot 객체를 지우지 못한다'; end if;
end $$;

do $$
begin
  insert into storage.objects (bucket_id, name) values ('mascot', 'evil.webp');
  raise exception '웅찌 버킷 테스트 실패: 학습자는 mascot에 올리지 못한다';
exception when insufficient_privilege then null;
end $$;

reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'mascot') = 0, '비로그인(anon)은 mascot 객체를 못 읽는다');

rollback;
