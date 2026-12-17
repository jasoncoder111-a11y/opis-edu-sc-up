#!/usr/bin/env bash
# 로컬 Postgres(pgvector)에 Supabase 대역 + 마이그레이션 + 시드를 적용하고 RLS 테스트를 실행한다.
# 운영 Supabase에는 접속하지 않는다. 필요: Docker
set -euo pipefail
cd "$(dirname "$0")/.."
NAME=opis-edu-test-db
PORT=${DB_TEST_PORT:-55432}
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" -e POSTGRES_PASSWORD=test -p "$PORT:5432" pgvector/pgvector:pg16 >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT
export PGPASSWORD=test
for _ in $(seq 1 30); do pg_isready -h localhost -p "$PORT" -U postgres >/dev/null 2>&1 && break; sleep 1; done
sleep 1
PSQL=(psql -h localhost -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -f supabase/tests/00_supabase_stub.sql
for f in supabase/migrations/*.sql; do echo "적용: $f"; "${PSQL[@]}" -f "$f"; done
"${PSQL[@]}" -f supabase/seed.sql
for f in supabase/tests/*.test.sql; do echo "테스트: $f"; "${PSQL[@]}" -f "$f"; done
# 선택: 파이프라인 DB 적재 통합 테스트 (python3 + psycopg 필요). DB_TEST_PYTEST=1 npm run db:test
if [ "${DB_TEST_PYTEST:-0}" = "1" ]; then
  echo "테스트: pipeline/tests/test_load_db.py, test_chunk.py, test_feedback.py"
  PIPELINE_TEST_DB_URL="postgresql://postgres:test@localhost:$PORT/postgres" python3 -m pytest pipeline/tests/test_load_db.py pipeline/tests/test_load_passed.py pipeline/tests/test_chunk.py pipeline/tests/test_feedback.py -q
fi
