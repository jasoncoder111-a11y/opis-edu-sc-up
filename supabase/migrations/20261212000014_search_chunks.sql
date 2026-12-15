-- RAG 하이브리드 검색 (T4.1 선행, 04_TRD 7절): 벡터(코사인) + 키워드(트라이그램) 점수, 지금 보고 있는 사건 우선.
-- 표·권한은 늘리지 않는다. security invoker라 호출한 사용자의 RLS(chunks_read)를 그대로 탄다:
-- 학습자는 게시된 사건의 청크만, 검수자·관리자는 전부.
--
--   p_query      질문 글. 키워드 점수에 쓴다 (500자까지만 본다)
--   p_embedding  질문 임베딩(1024차원, 정규화). 없으면 키워드 점수만으로 찾는다 (임베딩 장애 시에도 동작)
--   p_event_id   지금 보고 있는 사건. 그 사건의 청크에 가산점을 준다 (다른 사건을 막지는 않는다)
--   p_limit      돌려줄 개수 (1~20, 기본 8)
--
-- 점수: 임베딩이 있는 청크는 0.7×벡터 + 0.3×키워드, 없는 청크(임베딩 실패로 비운 행)는 키워드만. 같은 사건이면 +0.1.
-- pgvector·pg_trgm이 extensions 스키마에 있어 연산자·함수에 스키마를 적는다 (search_path = '').
-- 규모(사건 수십 건 × 청크 수십 개)에서는 전체를 훑어도 충분하다. 사건이 수백 건으로 늘면 후보를 먼저 좁힌다.
create function public.search_chunks(
  p_query text,
  p_embedding extensions.vector(1024) default null,
  p_event_id uuid default null,
  p_limit int default 8
)
returns table (
  chunk_id uuid,
  event_id uuid,
  document_id uuid,
  document_kind text,
  page int,
  section text,
  content text,
  score real,
  vector_score real,
  keyword_score real
)
language sql stable security invoker set search_path = ''
as $$
  with q as (
    select nullif(btrim(left(coalesce(p_query, ''), 500)), '') as txt
  ),
  scored as (
    select c.id as c_id, d.event_id as e_id, c.document_id as d_id, d.kind as d_kind,
           c.page as c_page, c.section as c_section, c.content as c_content,
           case when p_embedding is not null and c.embedding is not null
                then greatest(0, 1 - (c.embedding operator(extensions.<=>) p_embedding)) end as vs,
           case when q.txt is not null then extensions.word_similarity(q.txt, c.content) else 0 end as ks
    from public.chunks c
    join public.documents d on d.id = c.document_id
    cross join q
  ),
  ranked as (
    select s.*,
           (case when s.vs is null then s.ks else 0.7 * s.vs + 0.3 * s.ks end
            + case when p_event_id is not null and s.e_id = p_event_id then 0.1 else 0 end) as total
    from scored s
    where s.vs is not null or s.ks > 0
  )
  select r.c_id, r.e_id, r.d_id, r.d_kind, r.c_page, r.c_section, r.c_content,
         r.total::real, r.vs::real, r.ks::real
  from ranked r
  order by r.total desc, r.d_id, r.c_page, r.c_id
  limit least(greatest(coalesce(p_limit, 8), 1), 20)
$$;

revoke execute on function public.search_chunks(text, extensions.vector, uuid, int) from public, anon;
grant execute on function public.search_chunks(text, extensions.vector, uuid, int) to authenticated;
