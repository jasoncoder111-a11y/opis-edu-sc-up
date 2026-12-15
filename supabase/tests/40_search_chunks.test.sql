-- RAG 하이브리드 검색 테스트 (T4.1, 마이그레이션 20261212000014 → 017에서 사건 열 추가). 실패하면 예외로 중단된다. 실행: npm run db:test
-- 확인: 벡터·키워드 점수와 사건 우선, 임베딩 없는 청크·임베딩 없는 질문도 동작, 학습자는 게시된 사건의 청크만 본다,
--       행마다 어느 사건의 청크인지(폴더명·날짜·호기·제목) 함께 돌려준다.
\set ON_ERROR_STOP on
\o /dev/null
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(cond, false) then raise exception '검색 테스트 실패: %', msg; end if; end $$;

create function pg_temp.login(uid text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', uid, true) $$;

-- i번째 차원만 1인 1024차원 단위 벡터
create function pg_temp.unit(i int) returns extensions.vector language sql as $$
  select ('[' || string_agg(case when g = i then '1' else '0' end, ',' order by g) || ']')::extensions.vector
  from generate_series(1, 1024) g
$$;

-- 한글 트라이그램이 만들어지는지 (DB 로케일이 C면 한글이 버려져 키워드 점수가 0이 된다 → 운영 적용 전 같은 확인 필요)
select pg_temp.assert(cardinality(extensions.show_trgm('감속재')) > 0, '한글 트라이그램이 만들어져야 한다');

insert into public.allowed_email_domains (domain) values ('search.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000004a1', 'learner@search.test'),
  ('00000000-0000-0000-0000-0000000004b1', 'reviewer@search.test');
update public.profiles set role = 'reviewer' where id = '00000000-0000-0000-0000-0000000004b1';

insert into public.events (id, source_folder, event_date, unit, title, status) values
  ('40000000-0000-0000-0000-0000000000e1', 'search-test-e1', '2025-09-19', '시험1호기', '게시 사건 1', 'published'),
  ('40000000-0000-0000-0000-0000000000e2', 'search-test-e2', '2024-01-01', '시험2호기', '게시 사건 2', 'published'),
  ('40000000-0000-0000-0000-0000000000e3', 'search-test-e3', '2023-01-01', '시험3호기', '초안 사건', 'draft');
insert into public.documents (id, event_id, kind, storage_path) values
  ('40000000-0000-0000-0000-0000000000d1', '40000000-0000-0000-0000-0000000000e1', 'investigation', 'x/1.pdf'),
  ('40000000-0000-0000-0000-0000000000d2', '40000000-0000-0000-0000-0000000000e2', 'investigation', 'x/2.pdf'),
  ('40000000-0000-0000-0000-0000000000d3', '40000000-0000-0000-0000-0000000000e3', 'investigation', 'x/3.pdf');
insert into public.chunks (id, document_id, page, section, content, embedding, embedding_model) values
  ('40000000-0000-0000-0000-0000000000c1', '40000000-0000-0000-0000-0000000000d1', 7, '2.2 사건 전개과정', '감속재 펌프를 정지한 후 감속재 수위 감소가 멈췄다', pg_temp.unit(1), 'test'),
  ('40000000-0000-0000-0000-0000000000c2', '40000000-0000-0000-0000-0000000000d1', 8, '2.2 사건 전개과정', '필터 격실에서 누설수를 회수하였다', pg_temp.unit(2), 'test'),
  ('40000000-0000-0000-0000-0000000000c3', '40000000-0000-0000-0000-0000000000d1', 9, null, '원안위 지역사무소에 보고대상사건으로 구두보고하였다', null, null),
  ('40000000-0000-0000-0000-0000000000c4', '40000000-0000-0000-0000-0000000000d2', 3, null, '감속재 펌프를 정지한 후 감속재 수위 감소가 멈췄다', pg_temp.unit(1), 'test'),
  ('40000000-0000-0000-0000-0000000000c5', '40000000-0000-0000-0000-0000000000d3', 4, null, '감속재 펌프를 정지한 후 감속재 수위 감소가 멈췄다', pg_temp.unit(1), 'test');

-- 이 테스트가 넣은 청크만 본다 (시드에 청크가 있어도 흔들리지 않게)
create function pg_temp.hits(p_query text, p_embedding extensions.vector default null, p_event uuid default null, p_limit int default 8)
returns table (n bigint, chunk_id uuid, event_id uuid, score real, vector_score real, keyword_score real) language sql as $$
  select row_number() over (order by s.score desc, s.document_id, s.page, s.chunk_id), s.chunk_id, s.event_id, s.score, s.vector_score, s.keyword_score
  from public.search_chunks(p_query, p_embedding, p_event, p_limit) s
  where s.chunk_id::text like '40000000-%'
$$;

-- 학습자 -----------------------------------------------------------------
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000004a1');

-- 벡터 + 키워드: 뜻이 같은 청크가 위로, 초안 사건의 청크는 보이지 않는다
select pg_temp.assert((select chunk_id from pg_temp.hits('감속재 펌프 정지', pg_temp.unit(1)) where n = 1)
                      in ('40000000-0000-0000-0000-0000000000c1', '40000000-0000-0000-0000-0000000000c4'), '벡터·키워드가 모두 맞는 청크가 1위');
select pg_temp.assert(not exists (select 1 from pg_temp.hits('감속재 펌프 정지', pg_temp.unit(1))
                                  where event_id = '40000000-0000-0000-0000-0000000000e3'), '학습자는 초안 사건의 청크를 못 본다');
select pg_temp.assert((select vector_score from pg_temp.hits('감속재 펌프 정지', pg_temp.unit(1)) where n = 1) > 0.99, '벡터 점수는 코사인 유사도');
select pg_temp.assert((select keyword_score from pg_temp.hits('감속재 펌프 정지', pg_temp.unit(1)) where n = 1) > 0.3, '한글 키워드 점수');

-- 사건 우선: 같은 내용이면 지금 보고 있는 사건이 위
select pg_temp.assert((select event_id from pg_temp.hits('감속재 펌프 정지', pg_temp.unit(1), '40000000-0000-0000-0000-0000000000e2') where n = 1)
                      = '40000000-0000-0000-0000-0000000000e2', '보고 있는 사건(e2) 우선');
select pg_temp.assert((select event_id from pg_temp.hits('감속재 펌프 정지', pg_temp.unit(1), '40000000-0000-0000-0000-0000000000e1') where n = 1)
                      = '40000000-0000-0000-0000-0000000000e1', '보고 있는 사건(e1) 우선');
select pg_temp.assert(exists (select 1 from pg_temp.hits('감속재 펌프 정지', pg_temp.unit(1), '40000000-0000-0000-0000-0000000000e1')
                              where event_id = '40000000-0000-0000-0000-0000000000e2'), '다른 사건을 막지는 않는다');

-- 출처의 사건: 보고 있는 사건(e1)에서 물어도 다른 사건(e2)의 청크는 e2의 폴더명·날짜·호기·제목을 갖는다
select pg_temp.assert((select count(*) from public.search_chunks('감속재 펌프 정지', pg_temp.unit(1), '40000000-0000-0000-0000-0000000000e1') s
                       where s.chunk_id = '40000000-0000-0000-0000-0000000000c4' and s.event_id = '40000000-0000-0000-0000-0000000000e2'
                         and s.event_folder = 'search-test-e2' and s.event_date = date '2024-01-01'
                         and s.event_unit = '시험2호기' and s.event_title = '게시 사건 2' and s.page = 3) = 1,
                      '다른 사건의 청크는 그 사건의 폴더명·날짜·호기·제목과 함께 나온다');
select pg_temp.assert((select count(*) from public.search_chunks('감속재 펌프 정지', pg_temp.unit(1), '40000000-0000-0000-0000-0000000000e1') s
                       where s.chunk_id = '40000000-0000-0000-0000-0000000000c1' and s.event_folder = 'search-test-e1'
                         and s.event_date = date '2025-09-19' and s.event_unit = '시험1호기' and s.page = 7) = 1,
                      '보고 있는 사건의 청크도 사건 정보와 함께 나온다');
select pg_temp.assert(not exists (select 1 from public.search_chunks('감속재 펌프 정지', pg_temp.unit(1)) s
                                  where s.chunk_id::text like '40000000-%'
                                    and (s.event_folder is null or s.event_date is null or s.event_unit is null)),
                      '모든 행에 사건 정보가 있다');

-- 임베딩 없는 질문(임베딩 장애): 키워드만으로 찾는다
select pg_temp.assert((select chunk_id from pg_temp.hits('구두보고') where n = 1) = '40000000-0000-0000-0000-0000000000c3', '키워드만으로 검색');
select pg_temp.assert((select vector_score from pg_temp.hits('구두보고') where n = 1) is null, '임베딩 없는 질문은 벡터 점수 없음');
-- 임베딩 없는 청크도 키워드가 맞으면 하이브리드 결과에 나온다
select pg_temp.assert(exists (select 1 from pg_temp.hits('구두보고', pg_temp.unit(2)) where chunk_id = '40000000-0000-0000-0000-0000000000c3'),
                      '임베딩이 비어 있는 청크도 키워드로 찾는다');
-- 글 없이 벡터만
select pg_temp.assert((select chunk_id from pg_temp.hits('', pg_temp.unit(2)) where n = 1) = '40000000-0000-0000-0000-0000000000c2', '벡터만으로 검색');
-- 둘 다 없으면 결과 없음
select pg_temp.assert((select count(*) from public.search_chunks('   ')) = 0, '질문이 비면 결과 없음');
select pg_temp.assert((select count(*) from public.search_chunks(null)) = 0, 'null 질문도 결과 없음');

-- 개수 제한
select pg_temp.assert((select count(*) from public.search_chunks('감속재', pg_temp.unit(1), null, 1)) = 1, 'p_limit 1');
select pg_temp.assert((select count(*) from public.search_chunks('감속재', pg_temp.unit(1), null, 0)) = 1, 'p_limit 0은 1로');
select pg_temp.assert((select count(*) from public.search_chunks('감속재', pg_temp.unit(1), null, 999)) <= 20, 'p_limit 상한 20');

-- 검수자: 초안 사건의 청크도 본다 ------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000004b1');
select pg_temp.assert(exists (select 1 from pg_temp.hits('감속재 펌프 정지', pg_temp.unit(1))
                              where event_id = '40000000-0000-0000-0000-0000000000e3'), '검수자는 초안 사건의 청크도 본다');

-- 비로그인: 부를 수 없다 ----------------------------------------------------
reset role;
set local role anon;
select pg_temp.login('');
do $$ begin
  perform * from public.search_chunks('감속재');
  raise exception '검색 테스트 실패: 익명이 검색을 부르면 안 된다';
exception when insufficient_privilege then null; end $$;
reset role;

rollback;
\o
\echo '검색 테스트 통과'
