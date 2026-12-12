-- 로그인 사용자(authenticated)에게 public 테이블 권한을 준다.
-- 실제로 읽고 쓸 수 있는 행은 각 테이블의 RLS 정책이 제한한다(모든 테이블 RLS 켜짐, 뷰는 security_invoker).
-- 비로그인(anon)은 권한을 주지 않는다.
grant select, insert, update, delete on all tables in schema public to authenticated;
-- 프로필은 본인 표시 정보만 고칠 수 있게 (역할 등은 못 바꿈) — 20261212000005_rls 의 열 제한 유지
revoke update on public.profiles from authenticated;
grant update (display_name, job_mode, team_id) on public.profiles to authenticated;
