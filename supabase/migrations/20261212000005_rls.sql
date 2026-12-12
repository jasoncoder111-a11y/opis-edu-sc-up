-- OPIS-EDU 스키마 5/5: 행 수준 보안 (04_TRD 5절)
-- learner: 게시된 콘텐츠 읽기 + 본인 학습 기록
-- reviewer: 콘텐츠 전체 읽기 + 검수 쓰기
-- admin: 전체
-- 파이프라인·서버 라우트는 service_role(RLS 우회)로 쓴다.
-- XP·연속일·도감·배지는 점수 조작을 막기 위해 서버(service_role)만 기록한다.

do $$
declare t text;
begin
  foreach t in array array[
    'teams','profiles','events','documents','chunks','figures','timeline_items','causes','actions',
    'lessons','scenarios','scenes','choices','attempts','answers','notes','collection','badges',
    'user_badges','xp_ledger','streaks','seasons','season_progress','recommendations','ai_profiles',
    'ai_call_logs','rag_cache','ai_provenance','qa_runs','reviews','content_reports'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- 사용자 ------------------------------------------------------------
create policy teams_read on public.teams for select to authenticated using (true);
create policy teams_admin on public.teams for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy profiles_read_own on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
-- 역할(role) 변경은 서버 라우트(service_role)에서만: 컬럼 권한으로 막는다
revoke update on public.profiles from authenticated;
grant update (display_name, job_mode, team_id) on public.profiles to authenticated;

-- 사건 원천 ----------------------------------------------------------
create policy events_read on public.events for select to authenticated
  using (status = 'published' or public.is_staff());
create policy events_staff_write on public.events for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy documents_read on public.documents for select to authenticated
  using (public.is_staff() or exists (
    select 1 from public.events e where e.id = event_id and e.status = 'published'));

create policy chunks_read on public.chunks for select to authenticated
  using (public.is_staff() or exists (
    select 1 from public.documents d join public.events e on e.id = d.event_id
    where d.id = document_id and e.status = 'published'));

-- 사건 단위 콘텐츠: 본인 게시 + 사건 게시 / 스태프 전체 읽기·검수 쓰기
do $$
declare t text;
begin
  foreach t in array array['figures','timeline_items','causes','actions','lessons','scenarios'] loop
    execute format($f$
      create policy %1$s_read on public.%1$I for select to authenticated
        using (public.is_staff() or (status = 'published' and exists (
          select 1 from public.events e where e.id = event_id and e.status = 'published')))$f$, t);
    execute format($f$
      create policy %1$s_staff_write on public.%1$I for update to authenticated
        using (public.is_staff()) with check (public.is_staff())$f$, t);
  end loop;
end $$;

create policy scenes_read on public.scenes for select to authenticated
  using (public.is_staff() or (status = 'published' and exists (
    select 1 from public.scenarios s join public.events e on e.id = s.event_id
    where s.id = scenario_id and s.status = 'published' and e.status = 'published')));
create policy scenes_staff_write on public.scenes for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy choices_read on public.choices for select to authenticated
  using (public.is_staff() or (status = 'published' and exists (
    select 1 from public.scenes sc join public.scenarios s on s.id = sc.scenario_id
    join public.events e on e.id = s.event_id
    where sc.id = scene_id and sc.status = 'published' and s.status = 'published' and e.status = 'published')));
create policy choices_staff_write on public.choices for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- 학습 기록: 본인 행만 (admin은 읽기) -------------------------------
create policy attempts_own on public.attempts for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy attempts_insert_own on public.attempts for insert to authenticated
  with check (user_id = auth.uid());
create policy attempts_update_own on public.attempts for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy answers_own on public.answers for select to authenticated
  using (public.is_admin() or exists (
    select 1 from public.attempts a where a.id = attempt_id and a.user_id = auth.uid()));
create policy answers_insert_own on public.answers for insert to authenticated
  with check (exists (select 1 from public.attempts a where a.id = attempt_id and a.user_id = auth.uid()));

create policy notes_own on public.notes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notes_admin_read on public.notes for select to authenticated using (public.is_admin());

-- 서버만 쓰는 본인 기록 (읽기만 허용)
do $$
declare t text;
begin
  foreach t in array array['collection','user_badges','xp_ledger','streaks','season_progress'] loop
    execute format($f$
      create policy %1$s_read_own on public.%1$I for select to authenticated
        using (user_id = auth.uid() or public.is_admin())$f$, t);
  end loop;
end $$;

create policy badges_read on public.badges for select to authenticated using (true);
create policy seasons_read on public.seasons for select to authenticated using (true);

create policy recommendations_read on public.recommendations for select to authenticated
  using (from_user = auth.uid() or to_user = auth.uid());
create policy recommendations_insert on public.recommendations for insert to authenticated
  with check (from_user = auth.uid());

-- AI·검수 ------------------------------------------------------------
create policy ai_profiles_admin on public.ai_profiles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy ai_call_logs_admin on public.ai_call_logs for select to authenticated using (public.is_admin());
-- rag_cache: 정책 없음 → 서버(service_role)만 접근

create policy ai_provenance_read on public.ai_provenance for select to authenticated using (true);
create policy qa_runs_staff on public.qa_runs for select to authenticated using (public.is_staff());

create policy reviews_staff_read on public.reviews for select to authenticated using (public.is_staff());
create policy reviews_staff_insert on public.reviews for insert to authenticated
  with check (public.is_staff() and reviewer_id = auth.uid());

create policy reports_insert_own on public.content_reports for insert to authenticated
  with check (user_id = auth.uid());
create policy reports_read on public.content_reports for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

-- 동료 통계 뷰는 집계만 노출: 로그인 사용자만 읽기
revoke all on public.scene_choice_stats from anon;
grant select on public.scene_choice_stats to authenticated;
