-- 이 프로젝트는 public 테이블에 역할별 기본 권한이 없다(운영에서 확인, 2026-12-12).
-- 그림 가져오기 스크립트(service_role)가 쓰는 테이블만 명시적으로 연다.
-- authenticated/anon 권한은 별도 마이그레이션에서 정한다.
grant select on public.events to service_role;
grant select, insert, update on public.figures to service_role;
