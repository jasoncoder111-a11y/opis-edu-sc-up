-- RAG 사용자 일일 한도·답변 캐시 (T4.4, 04_TRD 7절 "한도: 사용자당 하루 20회, 동일 질문은 rag_cache 재사용")
-- search_chunks(014)에 기대지 않는다: 014 없이도 적용된다.
--
-- 1) 일일 한도: rag_usage(사용자·날짜 1행). 날짜는 서울(Asia/Seoul) 기준 (팀 리그·3분 도전과 같다).
--    rag_use()가 "늘리고 확인"을 한 문장(upsert ... where count < 20)으로 해서 동시에 여러 번 불러도 20회를 넘지 않는다.
--    학습자는 표를 직접 읽거나 쓰지 못하고 rag_use()·rag_remaining()으로만 쓴다(자기 것만). 7일 지난 행은 지운다.
--    답변이 실패해도 되돌리지 않는다: 되돌리는 함수를 학습자에게 열면 한도를 마음대로 비울 수 있다.
-- 2) 답변 캐시: rag_cache(04 마이그레이션)는 정책이 없어 서버(service_role)만 쓴다. 읽기·쓰기는 아래 두 함수로만.
--    키 = (질문 해시, 사건 id). 질문은 공백을 하나로 줄이고 소문자로 바꾼 뒤 sha256. 사건 없이 물은 질문도 캐시하도록
--    기본 키(event_id가 not null이 된다)를 "null도 같은 값으로 보는 unique"로 바꾼다.
--    검수자·관리자의 답변은 게시 전 사건 청크를 근거로 했을 수 있어 저장하지 않는다(학습자 답변만 저장 → 게시된 내용만).
--    게시된 사건이 게시 취소되면 그 사건을 인용한 답변이 남지 않도록 캐시를 모두 비운다(드문 일, 다시 채워진다).

-- 1) 일일 한도 ----------------------------------------------------------
create table public.rag_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count int not null default 0 check (count between 0 and 20),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.rag_usage enable row level security;
-- 정책 없음 + 권한 회수: 함수로만 쓴다
revoke all on public.rag_usage from public, anon, authenticated;

-- 한 번 쓴다. 남은 횟수 안이면 allowed = true, remaining = 이번 것을 쓰고 남은 횟수. 다 썼으면 false, 0.
create function public.rag_use()
returns table (allowed boolean, remaining int)
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Seoul')::date;
  used int;
begin
  if uid is null then
    raise exception '로그인이 필요합니다' using errcode = 'insufficient_privilege';
  end if;
  insert into public.rag_usage as u (user_id, day, count) values (uid, today, 1)
  on conflict (user_id, day) do update set count = u.count + 1, updated_at = now()
    where u.count < 20
  returning u.count into used;
  delete from public.rag_usage where user_id = uid and day < today - 7;
  if used is null then
    return query select false, 0;
  else
    return query select true, 20 - used;
  end if;
end $$;

-- 오늘 남은 횟수 (쓰지 않고 본다)
create function public.rag_remaining()
returns int
language sql stable security definer set search_path = ''
as $$
  select 20 - coalesce((select u.count from public.rag_usage u
                        where u.user_id = auth.uid() and u.day = (now() at time zone 'Asia/Seoul')::date), 0)
$$;

revoke execute on function public.rag_use() from public, anon;
revoke execute on function public.rag_remaining() from public, anon;
grant execute on function public.rag_use() to authenticated, service_role;
grant execute on function public.rag_remaining() to authenticated, service_role;

-- 2) 답변 캐시 ----------------------------------------------------------
alter table public.rag_cache drop constraint rag_cache_pkey;
alter table public.rag_cache alter column event_id drop not null;  -- 기본 키가 붙였던 not null도 푼다
alter table public.rag_cache add constraint rag_cache_key unique nulls not distinct (question_hash, event_id);
revoke all on public.rag_cache from public, anon, authenticated;

create function public.rag_question_hash(p_question text)
returns text
language sql immutable set search_path = ''
as $$
  select encode(sha256(convert_to(lower(btrim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g'))), 'UTF8')), 'hex')
$$;

-- 캐시된 답변 문장들 (없으면 null). citations = [{text, citations:[{n, documentKind, page}]}]
create function public.rag_cache_get(p_question text, p_event_id uuid default null)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select c.citations from public.rag_cache c
  where c.question_hash = public.rag_question_hash(p_question)
    and c.event_id is not distinct from p_event_id
$$;

-- 답변을 저장한다. 물은 사람이 검수자·관리자면 저장하지 않는다. 같은 키가 있으면 그대로 둔다.
create function public.rag_cache_put(p_user uuid, p_question text, p_event_id uuid, p_answer text, p_sentences jsonb)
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
  insert into public.rag_cache (question_hash, event_id, answer, citations)
  values (public.rag_question_hash(p_question), p_event_id, p_answer, p_sentences)
  on conflict on constraint rag_cache_key do nothing;
  get diagnostics stored = row_count;
  return stored > 0;
end $$;

-- 서버(service_role)만 부른다: 학습자가 부르면 남이 볼 답변을 지어 넣을 수 있다
revoke execute on function public.rag_question_hash(text) from public, anon, authenticated;
revoke execute on function public.rag_cache_get(text, uuid) from public, anon, authenticated;
revoke execute on function public.rag_cache_put(uuid, text, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.rag_question_hash(text) to service_role;
grant execute on function public.rag_cache_get(text, uuid) to service_role;
grant execute on function public.rag_cache_put(uuid, text, uuid, text, jsonb) to service_role;

-- 게시 취소되면 캐시를 비운다
create function public.clear_rag_cache_on_unpublish() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.rag_cache where true;
  return null;
end $$;
revoke execute on function public.clear_rag_cache_on_unpublish() from public, anon, authenticated;

create trigger events_clear_rag_cache
  after update of status on public.events
  for each row when (old.status = 'published' and new.status is distinct from 'published')
  execute function public.clear_rag_cache_on_unpublish();
