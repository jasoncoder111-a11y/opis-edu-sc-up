-- RAG 출처에 사건을 싣는다 (T4.1 보완, 03_PRD F-RAG-02 "출처 인용", 04_TRD 7절). 014·015 뒤에 적용한다.
-- search_chunks(014)는 보고 있는 사건에 가산점만 주고 다른 사건을 막지 않는다. 그래서 다른 사건의 청크가 근거로 쓰일 수 있는데,
-- 지금까지 인용은 문서·쪽만 가져서 "조사보고서 7쪽"이 어느 사건의 보고서인지 알 수 없었다.
--
-- 1) search_chunks: 돌려주는 열에 사건 폴더명·날짜·호기·제목을 더한다. 점수·순서·인자·권한은 014와 같다
--    (0.7×벡터 + 0.3×키워드, 같은 사건 +0.1, 다른 사건을 막지 않는다, 최대 20개).
--    돌려주는 표의 모양이 달라져 create or replace로는 못 바꾼다 → 지우고 다시 만든다(권한도 다시 준다).
--    security invoker 그대로: chunks·documents·events 모두 호출한 사용자의 RLS를 탄다(학습자는 게시된 사건만).
-- 2) rag_cache: 저장된 인용(JSON)에 사건이 없는 예전 답은 다시 보여 주지 않는다(앱이 읽을 때 걸러 낸다).
--    남아 있으면 같은 질문이 계속 캐시를 못 쓰므로 한 번 비우고, rag_cache_put이 그런 행은 새 답으로 바꾸게 한다
--    (이 마이그레이션과 앱 배포 사이에 예전 앱이 저장한 행도 스스로 정리된다). 사건이 있는 답은 지금처럼 덮어쓰지 않는다.
--    표·정책·권한은 그대로다.

-- 1) 검색 ----------------------------------------------------------------
drop function public.search_chunks(text, extensions.vector, uuid, int);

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
  keyword_score real,
  event_folder text,   -- events.source_folder = 앱 사건 id (/events/[id])
  event_date date,
  event_unit text,
  event_title text
)
language sql stable security invoker set search_path = ''
as $$
  with q as (
    select nullif(btrim(left(coalesce(p_query, ''), 500)), '') as txt
  ),
  scored as (
    select c.id as c_id, d.event_id as e_id, c.document_id as d_id, d.kind as d_kind,
           c.page as c_page, c.section as c_section, c.content as c_content,
           e.source_folder as e_folder, e.event_date as e_date, e.unit as e_unit, e.title as e_title,
           case when p_embedding is not null and c.embedding is not null
                then greatest(0, 1 - (c.embedding operator(extensions.<=>) p_embedding)) end as vs,
           case when q.txt is not null then extensions.word_similarity(q.txt, c.content) else 0 end as ks
    from public.chunks c
    join public.documents d on d.id = c.document_id
    join public.events e on e.id = d.event_id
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
         r.total::real, r.vs::real, r.ks::real,
         r.e_folder, r.e_date, r.e_unit, r.e_title
  from ranked r
  order by r.total desc, r.d_id, r.c_page, r.c_id
  limit least(greatest(coalesce(p_limit, 8), 1), 20)
$$;

revoke execute on function public.search_chunks(text, extensions.vector, uuid, int) from public, anon;
grant execute on function public.search_chunks(text, extensions.vector, uuid, int) to authenticated;

-- 2) 답변 캐시 ------------------------------------------------------------
-- 저장 모양: [{text, citations:[{n, eventId, eventFolder, eventLabel, documentKind, page}]}]
delete from public.rag_cache where true;

-- 015와 같되, 같은 키의 저장된 답에 사건 없는 인용이 있으면 새 답으로 바꾼다. 인자·권한(service_role 전용)은 그대로.
create or replace function public.rag_cache_put(p_user uuid, p_question text, p_event_id uuid, p_answer text, p_sentences jsonb)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  stored int;
begin
  if p_user is null or p_answer is null or btrim(p_answer) = ''
     or jsonb_typeof(p_sentences) is distinct from 'array' or jsonb_array_length(p_sentences) = 0 then
    return false;
  end if;
  if exists (select 1 from public.profiles p where p.id = p_user and p.role in ('reviewer', 'admin')) then
    return false;
  end if;
  insert into public.rag_cache as c (question_hash, event_id, answer, citations)
  values (public.rag_question_hash(p_question), p_event_id, p_answer, p_sentences)
  on conflict on constraint rag_cache_key do update
    set answer = excluded.answer, citations = excluded.citations, created_at = now()
    where jsonb_path_exists(c.citations, '$[*].citations[*] ? (!exists(@.eventFolder))');
  get diagnostics stored = row_count;
  return stored > 0;
end $$;
