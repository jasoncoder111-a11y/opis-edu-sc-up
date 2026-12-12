-- 학습 진도 스냅샷 (스프린트 1 S1.3, 임시 저장 구조)
-- 시나리오·장면이 아직 저장소(로컬 콘텐츠)에 있어 attempts·answers·notes의 uuid 참조를 쓸 수 없다.
-- 콘텐츠 파이프라인(스프린트 2)으로 시나리오가 DB에 들어오면 정규 테이블로 옮기고 이 표는 정리한다.
-- XP는 본인 화면에만 쓰이고 공개 순위가 없어(03_PRD F-GAM-05는 P2) 본인 쓰기를 허용한다.

create table public.learner_progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint learner_progress_data_object check (jsonb_typeof(data) = 'object'),
  constraint learner_progress_data_size check (pg_column_size(data) < 262144)
);

alter table public.learner_progress enable row level security;

create policy learner_progress_read on public.learner_progress for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy learner_progress_insert_own on public.learner_progress for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy learner_progress_update_own on public.learner_progress for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, update on public.learner_progress to authenticated;
