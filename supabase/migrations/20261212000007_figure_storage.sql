-- 사건 그림(보고서 이미지) 저장: 비공개 Storage 버킷 + figures 보강
-- 업로드는 service_role(가져오기 스크립트)만. 읽기는 figures 행을 볼 수 있는 로그인 사용자만.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('figures', 'figures', false, 10485760, array['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
on conflict (id) do nothing;

alter table public.figures
  add column source_name text unique,                       -- 원본 저장소 파일명 (재실행 시 중복 방지)
  add column rotation int not null default 0 check (rotation in (0, 90, 180, 270)),
  add column ocr_text text;

create index figures_event_idx on public.figures (event_id, page);

-- 객체 읽기: 같은 경로의 figures 행이 보이는 경우에만 (figures RLS가 그대로 적용됨)
create policy figures_objects_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'figures'
    and exists (select 1 from public.figures f where f.storage_path = storage.objects.name)
  );
