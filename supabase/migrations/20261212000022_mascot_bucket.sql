-- 캐릭터 '웅찌' 이미지 버킷 (T10.3, docs/10_캐릭터_웅찌_적용계획 3·6절)
-- 공개 저장소에 이미지를 두지 않는다 → 비공개 버킷에 두고 로그인 사용자만 읽는다 (앱은 /api/mascot/[name]이 사용자 세션으로 내려받아 내준다).
-- 업로드는 담당자(KO)가 Supabase 대시보드에서 직접 (po_01~po_20, fe_01~fe_10, ds_01~ds_10 .webp). 쓰기 정책은 두지 않는다.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mascot', 'mascot', false, 1048576, array['image/webp'])
on conflict (id) do nothing;

-- 객체 읽기: 로그인 사용자, mascot 버킷만
create policy mascot_objects_read on storage.objects
  for select to authenticated
  using (bucket_id = 'mascot');
