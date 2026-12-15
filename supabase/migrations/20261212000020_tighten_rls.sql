-- 보안 점검(T8.4) RLS 조이기 두 가지 (04_TRD 5절)
-- 1) ai_provenance: 로그인 사용자 누구나 전체(초안 출처 포함)를 읽던 정책을 좁힌다.
--    학습자는 사람이 게시한 대상의 출처만: 게시 사건의 게시 시나리오(scenario),
--    게시 구조화 행이 하나라도 있는 게시 사건(event_structure) — adapters/supabase/provenance.ts 규칙과 같다.
--    스태프(검수자·관리자)는 전체를 읽는다(/admin/scenarios 검수 화면).
-- 2) figures: 그림 검수는 앱에서 관리자만(/admin/figures, adminSession) → DB 쓰기도 관리자만.
--    insert·delete 정책은 원래 없다(가져오기는 service_role) → 그대로 둔다. 읽기 정책은 바꾸지 않는다.
--    storage.objects의 figures 버킷은 읽기 정책(figures_objects_read)만 있어 바꿀 것이 없다.

-- 1) ai_provenance ---------------------------------------------------
-- 구조화 네 표의 사건별 게시 행 확인용 (정책의 exists가 사건 id로 찾는다)
create index if not exists timeline_items_event_idx on public.timeline_items (event_id);
create index if not exists causes_event_idx on public.causes (event_id);
create index if not exists actions_event_idx on public.actions (event_id);
create index if not exists lessons_event_idx on public.lessons (event_id);

drop policy ai_provenance_read on public.ai_provenance;
create policy ai_provenance_read on public.ai_provenance for select to authenticated
  using (
    (select public.is_staff())
    or (target_type = 'scenario' and exists (
      select 1 from public.scenarios s join public.events e on e.id = s.event_id
      where s.id = target_id and s.status = 'published' and e.status = 'published'))
    or (target_type = 'event_structure' and exists (
      select 1 from public.events e
      where e.id = target_id and e.status = 'published'
        and (exists (select 1 from public.timeline_items x where x.event_id = e.id and x.status = 'published')
          or exists (select 1 from public.causes x where x.event_id = e.id and x.status = 'published')
          or exists (select 1 from public.actions x where x.event_id = e.id and x.status = 'published')
          or exists (select 1 from public.lessons x where x.event_id = e.id and x.status = 'published'))))
  );

-- 2) figures ---------------------------------------------------------
drop policy figures_staff_write on public.figures;
create policy figures_admin_write on public.figures for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
