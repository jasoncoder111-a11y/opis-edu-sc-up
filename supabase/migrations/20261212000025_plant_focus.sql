-- 학습자 노형·발전소 선택 사본 (T3.16, F-USR-06, docs/13_노형별학습 5.2절)
-- 원천은 learner_progress.data.plantFocus. profiles에는 job_mode처럼 저장 때 같이 쓰는 사본을 둔다(관리자 통계·팀 기본값용).
-- 키가 기준표(src/domain/plant.ts)에 있는지는 앱이 검사한다 → 발전소 표가 바뀌어도 마이그레이션이 필요 없다. DB는 글자·길이만 막는다.
-- RLS: 새 정책 없음. 기존 profiles_read_own·profiles_update_own(본인 행만, 005)을 그대로 쓴다.

alter table public.profiles
  add column plant_focus_kind text check (plant_focus_kind in ('reactor', 'plant')),
  add column plant_focus_key text check (plant_focus_key ~ '^[a-z0-9:,가-힣-]{1,80}$'),
  -- 둘이 함께 비거나(선택 안 함) 함께 찬다
  add constraint profiles_plant_focus_pair check ((plant_focus_kind is null) = (plant_focus_key is null));

-- 열 권한: 013의 학습자 목록 + 두 열. team_id·role은 계속 막는다
revoke update on public.profiles from authenticated;
grant update (display_name, job_mode, league_opt_in, plant_focus_kind, plant_focus_key) on public.profiles to authenticated;
