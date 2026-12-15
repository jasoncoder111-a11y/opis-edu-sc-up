#!/usr/bin/env bash
# scripts/migrate.sh(운영 적용 스크립트, migrate.yml)를 로컬 Postgres에서 시험한다. 운영 DB에는 접속하지 않는다. 필요: Docker
#  A. 빈 DB: dry run은 아무것도 안 바꿈 → 전부 적용 → 다시 실행하면 적용 0개 (멱등)
#  B. 손으로 001~012만 적용(기록 표 없음): assume 없이 실행하면 멈춤 → assume=012, target=015 → 나머지 → 다시 0개
#  C. 실패 파일: 그 파일은 되돌아가고 기록도 안 남고 뒤 파일은 적용 안 함
set -euo pipefail
cd "$(dirname "$0")/.."
NAME=opis-edu-migrate-test
PORT=${MIGRATE_TEST_PORT:-55433}
export PGPASSWORD=test
TMP=$(mktemp -d)
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
export SUPABASE_DB_URL="postgresql://postgres:test@localhost:$PORT/postgres"
export GITHUB_STEP_SUMMARY="$TMP/summary.md"
PSQL=(psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -q -At)

fresh_db() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  docker run -d --name "$NAME" -e POSTGRES_PASSWORD=test -p "$PORT:5432" pgvector/pgvector:pg16 >/dev/null
  for _ in $(seq 1 30); do pg_isready -h localhost -p "$PORT" -U postgres >/dev/null 2>&1 && break; sleep 1; done
  sleep 1
  "${PSQL[@]}" -f supabase/tests/00_supabase_stub.sql
}
run() { # 환경변수 지정 후 migrate.sh 실행, 출력은 $TMP/out
  : >"$GITHUB_STEP_SUMMARY"
  local code=0
  env "$@" bash scripts/migrate.sh >"$TMP/out" 2>&1 || code=$?
  cat "$TMP/out"
  return $code
}
has() { if grep -q "$1" "$TMP/out"; then echo 0; else echo 1; fi; }
recorded() { "${PSQL[@]}" -c "select count(*) from supabase_migrations.schema_migrations"; }
expect() { if [ "$1" != "$2" ]; then echo "실패: $3 (기대 $2, 실제 $1)"; exit 1; fi; echo "통과: $3"; }
total=$(find supabase/migrations -maxdepth 1 -name '*.sql' | wc -l | tr -d ' ')

echo "== A. 빈 DB"
fresh_db
run DRY_RUN=true
expect "$("${PSQL[@]}" -c "select to_regclass('supabase_migrations.schema_migrations') is null and to_regclass('public.events') is null")" t "dry run은 DB를 바꾸지 않음"
run DRY_RUN=false
expect "$(recorded)" "$total" "전부 적용·기록"
run DRY_RUN=false
expect "$(has "적용할 마이그레이션 없음")" 0 "두 번째 실행은 적용 0개"
expect "$(recorded)" "$total" "기록 수 그대로"

echo "== B. 손으로 001~012 적용, 기록 표 없음"
fresh_db
for f in supabase/migrations/2026121200000[1-9]_*.sql supabase/migrations/2026121200001[0-2]_*.sql; do "${PSQL[@]}" -f "$f"; done
code=0; run DRY_RUN=false || code=$?
expect "$code" 1 "기록 없고 assume 없으면 멈춤"
expect "$("${PSQL[@]}" -c "select to_regclass('public.weekly_activity') is null")" t "멈출 때 아무것도 적용 안 함"
run DRY_RUN=true ASSUME_APPLIED_THROUGH=20261212000012 TARGET=20261212000015
expect "$(has "통과: Postgres 15 이상")" 0 "dry run 사전 점검(015) 표시"
expect "$(has "통과: 한글 트라이그램")" 0 "dry run 사전 점검(014) 표시"
run DRY_RUN=false ASSUME_APPLIED_THROUGH=20261212000012 TARGET=20261212000015
expect "$(recorded)" 15 "012까지 기록 + 013~015 적용"
run DRY_RUN=false
expect "$(recorded)" "$total" "기록만으로 나머지 적용 (assume 불필요)"
run DRY_RUN=false
expect "$(has "적용할 마이그레이션 없음")" 0 "다시 실행하면 적용 0개"

echo "== C. 실패 파일"
mkdir -p "$TMP/mig"
cp supabase/migrations/*.sql "$TMP/mig/"
printf 'create table public.migrate_test_marker (id int);\nselect 1/0;\n' >"$TMP/mig/20991231000001_broken.sql"
printf 'create table public.migrate_test_after (id int);\n' >"$TMP/mig/20991231000002_after.sql"
code=0; run DRY_RUN=false MIGRATIONS_DIR="$TMP/mig" || code=$?
expect "$code" 1 "실패하면 0이 아닌 코드로 끝남"
expect "$("${PSQL[@]}" -c "select to_regclass('public.migrate_test_marker') is null and to_regclass('public.migrate_test_after') is null")" t "실패 파일은 되돌아가고 뒤 파일은 적용 안 함"
expect "$(recorded)" "$total" "실패 파일은 기록 안 됨"
echo "migrate.sh 시험 통과"
