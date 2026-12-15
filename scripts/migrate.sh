#!/usr/bin/env bash
# supabase/migrations 중 아직 적용되지 않은 파일을 버전 순서대로 적용한다 (T0.11, migrate.yml).
# 연결 문자열은 출력하지 않는다.
#
# 환경변수
#   SUPABASE_DB_URL          필수. 적용할 DB (운영: Session pooler URI)
#   DRY_RUN                  true(기본)면 대기 목록·사전 점검만 보고 멈춘다. false면 적용한다
#   TARGET                   (선택) 이 버전까지만 적용 (예 20261212000015). 비우면 전부
#   ASSUME_APPLIED_THROUGH   (선택) 적용 기록이 없는 파일 중 이 버전 이하는 "이미 적용됨"으로 본다.
#                            SQL 편집기로 손으로 적용해 기록이 없을 때만 쓴다. 실제 적용 때 기록으로 남긴다
#   MIGRATIONS_DIR           (선택) 기본 supabase/migrations
#   GITHUB_STEP_SUMMARY      (선택) 요약(파일 이름만)을 덧붙일 파일
#
# 적용 여부 판단
#   1) supabase_migrations.schema_migrations (Supabase CLI와 같은 기록 표)에 버전이 있거나,
#      name 열이 파일 이름(버전 뒤 부분)과 같으면 적용됨. 표가 없으면 기록 없음으로 본다.
#   2) 기록이 없는 파일은 ASSUME_APPLIED_THROUGH 이하면 적용됨으로 본다.
#   3) 안전장치: 적용 안 된 파일 뒤에 적용된 파일이 있으면(순서 어긋남) 멈춘다.
#      public 표가 이미 있는데 적용으로 판단된 파일이 하나도 없으면 멈추고 ASSUME_APPLIED_THROUGH를 요구한다.
#   파일마다 한 트랜잭션(--single-transaction)으로 "파일 적용 + 기록 1행"을 함께 한다 → 실패하면 그 파일은 통째로 되돌아가고
#   기록도 남지 않는다. 첫 실패에서 멈춘다. 이미 적용된 파일을 잘못 다시 돌리면 대부분 "already exists"로 실패하고 되돌아간다.
set -euo pipefail
cd "$(dirname "$0")/.."

DIR=${MIGRATIONS_DIR:-supabase/migrations}
DRY_RUN=${DRY_RUN:-true}
TARGET=$(printf '%s' "${TARGET:-}" | tr -d '[:space:]')
ASSUME=$(printf '%s' "${ASSUME_APPLIED_THROUGH:-}" | tr -d '[:space:]')
SUMMARY=${GITHUB_STEP_SUMMARY:-/dev/null}
export PGCLIENTENCODING=UTF8
if [ -z "${SUPABASE_DB_URL:-}" ]; then echo "::error::SUPABASE_DB_URL이 비어 있습니다."; exit 1; fi

PSQL=(psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -q -At)
q() { "${PSQL[@]}" -c "$1"; }
out() { printf '%s\n' "$*" | tee -a "$SUMMARY"; }
fail() { out ""; out "**중단:** $*"; echo "::error::$*"; exit 1; }

case "$DRY_RUN" in true|false) ;; *) fail "DRY_RUN은 true 또는 false여야 합니다." ;; esac

# 파일 목록 (버전 순서) -------------------------------------------------------
files=(); versions=(); names=()
while IFS= read -r f; do
  b=$(basename "$f")
  [[ "$b" =~ ^([0-9]{14})_([a-z0-9_]+)\.sql$ ]] || fail "마이그레이션 파일 이름 형식이 아닙니다: $b"
  files+=("$f"); versions+=("${BASH_REMATCH[1]}"); names+=("${BASH_REMATCH[2]}")
done < <(find "$DIR" -maxdepth 1 -name '*.sql' | LC_ALL=C sort)
[ "${#files[@]}" -gt 0 ] || fail "$DIR 에 마이그레이션 파일이 없습니다."

known_version() { local v; for v in "${versions[@]}"; do [ "$v" = "$1" ] && return 0; done; return 1; }
for pair in "TARGET:$TARGET" "ASSUME_APPLIED_THROUGH:$ASSUME"; do
  k=${pair%%:*}; v=${pair#*:}
  [ -z "$v" ] && continue
  [[ "$v" =~ ^[0-9]{14}$ ]] || fail "$k 는 14자리 버전이어야 합니다 (예 20261212000012)."
  known_version "$v" || fail "$k=$v 에 해당하는 마이그레이션 파일이 없습니다."
done

# DB 상태 --------------------------------------------------------------------
out "## DB 마이그레이션 ($([ "$DRY_RUN" = true ] && echo '점검만 (dry run)' || echo '적용'))"
out ""
q "select 1" >/dev/null || fail "DB에 연결하지 못했습니다."
out "- Postgres 버전: $(q "select current_setting('server_version')" | cut -d' ' -f1) (접속 역할: $(q 'select current_user'))"

declare -A recorded=()
has_table=$(q "select to_regclass('supabase_migrations.schema_migrations') is not null")
if [ "$has_table" = t ]; then
  has_name=$(q "select exists (select from information_schema.columns where table_schema = 'supabase_migrations' and table_name = 'schema_migrations' and column_name = 'name')")
  sel="select version from supabase_migrations.schema_migrations"
  [ "$has_name" = t ] && sel="$sel union select 'name:' || name from supabase_migrations.schema_migrations where name is not null"
  while IFS= read -r r; do [ -n "$r" ] && recorded["$r"]=1; done < <(q "$sel")
  out "- 적용 기록 표 \`supabase_migrations.schema_migrations\`: 있음 (${#recorded[@]}개 항목)"
else
  out "- 적용 기록 표 \`supabase_migrations.schema_migrations\`: 없음 (실제 적용 때 만든다)"
fi
[ -n "$ASSUME" ] && out "- 기록 없는 파일은 \`$ASSUME\` 이하를 적용됨으로 봄 (assume_applied_through)"
[ -n "$TARGET" ] && out "- 적용 상한: \`$TARGET\` (target)"

# 파일별 판단 -----------------------------------------------------------------
state=(); pending=(); any_applied=false; gap=""
for i in "${!files[@]}"; do
  v=${versions[$i]}; n=${names[$i]}
  if [ -n "${recorded[$v]:-}" ]; then s="기록됨"
  elif [ -n "${recorded[name:$n]:-}" ] || [ -n "${recorded[name:${v}_$n]:-}" ]; then s="기록됨(이름)"
  elif [ -n "$ASSUME" ] && [[ "$v" < "$ASSUME" || "$v" == "$ASSUME" ]]; then s="적용됨으로 봄"
  elif [ -n "$TARGET" ] && [[ "$v" > "$TARGET" ]]; then s="대기(target 밖)"
  else s="대기"; pending+=("$i")
  fi
  state+=("$s")
  case "$s" in
    기록됨*|적용됨으로*)
      any_applied=true
      for j in "${!state[@]}"; do case "${state[$j]}" in 대기*) gap="${versions[$j]}_${names[$j]} 가 적용 안 됐는데 뒤 파일 ${v}_$n 는 적용됨" ;; esac; done ;;
  esac
done

out ""
out "| 파일 | 상태 |"
out "|---|---|"
for i in "${!files[@]}"; do out "| \`$(basename "${files[$i]}")\` | ${state[$i]} |"; done
out ""

[ -z "$gap" ] || fail "순서가 어긋났습니다: $gap. 번호 순서대로 적용해야 합니다. 기록 표와 실제 DB를 확인해 주세요."
if [ "$any_applied" = false ]; then
  has_public=$(q "select exists (select from pg_tables where schemaname = 'public')")
  [ "$has_public" = f ] || fail "public 표가 이미 있는데 적용 기록이 없습니다. 손으로 적용한 마지막 버전을 assume_applied_through에 넣어 다시 실행해 주세요."
fi

if [ "${#pending[@]}" -eq 0 ]; then
  out "적용할 마이그레이션 없음."
  exit 0
fi
out "적용 대기 ${#pending[@]}개: $(for i in "${pending[@]}"; do printf '%s ' "${versions[$i]}"; done)"

# 사전 점검 (대기 파일이 필요로 하는 것만) -------------------------------------
out ""
out "### 사전 점검"
problems=0
check() { # 설명, SQL(참/거짓 1개)
  local r
  r=$(q "$2" 2>/dev/null) || r="오류"
  if [ "$r" = t ]; then out "- 통과: $1"; else out "- **실패**: $1"; problems=$((problems + 1)); fi
}
is_pending() { local i; for i in "${pending[@]}"; do [ "${names[$i]}" = "$1" ] && return 0; done; return 1; }
check "DB 쓰기 가능 (읽기 전용 아님)" "select not pg_is_in_recovery() and current_setting('transaction_read_only') = 'off'"
if is_pending core; then
  out "- 확장(vector·pg_trgm)은 대기 중인 001(core)이 설치하므로 확인 생략"
elif is_pending search_chunks || is_pending search_chunks_event; then
  check "extensions 스키마의 vector 확장 (014·017)" "select exists (select from pg_extension e join pg_namespace s on s.oid = e.extnamespace where e.extname = 'vector' and s.nspname = 'extensions')"
  check "한글 트라이그램: extensions.show_trgm('감속재')가 비어 있지 않음 (014, 로케일 C면 실패)" "select cardinality(extensions.show_trgm('감속재')) > 0"
fi
if is_pending rag_limit_cache; then
  check "Postgres 15 이상 (015: unique nulls not distinct)" "select current_setting('server_version_num')::int >= 150000"
fi
if is_pending mascot_bucket; then
  check "Storage 버킷 표 storage.buckets (022)" "select to_regclass('storage.buckets') is not null"
fi
[ "$problems" -eq 0 ] || fail "사전 점검 실패 ${problems}건. 고친 뒤 다시 실행해 주세요."

if [ "$DRY_RUN" = true ]; then
  out ""
  out "dry run이라 여기서 멈춥니다. 적용하려면 dry_run을 끄고 같은 값으로 다시 실행해 주세요."
  exit 0
fi

# 적용 ------------------------------------------------------------------------
# 기록 표: Supabase CLI와 같은 모양(version 기본 키, statements, name) → 나중에 CLI를 써도 이어진다.
q "create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text not null primary key);
alter table supabase_migrations.schema_migrations add column if not exists statements text[];
alter table supabase_migrations.schema_migrations add column if not exists name text;"

# 이름으로 찾았거나 적용됨으로 본 파일을 버전으로 기록 → 다음 실행부터는 기록만으로 정확히 판단한다
rec=""
for i in "${!files[@]}"; do
  case "${state[$i]}" in 기록됨\(이름\)|적용됨으로*) rec="$rec('${versions[$i]}','${names[$i]}')," ;; esac
done
if [ -n "$rec" ]; then
  q "insert into supabase_migrations.schema_migrations (version, name) values ${rec%,} on conflict (version) do nothing"
  out "- 이미 적용된 것으로 본 파일을 적용 기록에 남김"
fi

out ""
out "### 적용 결과"
done_n=0
for i in "${pending[@]}"; do
  f=${files[$i]}; v=${versions[$i]}; n=${names[$i]}
  echo "적용: $(basename "$f")"
  if "${PSQL[@]}" --single-transaction \
      -c "set local lock_timeout = '15s'" \
      -f "$f" \
      -c "insert into supabase_migrations.schema_migrations (version, name) values ('$v', '$n')"; then
    out "- 적용: \`$(basename "$f")\`"
    done_n=$((done_n + 1))
  else
    out "- **실패**: \`$(basename "$f")\` (이 파일은 통째로 되돌아감, 뒤 파일은 적용 안 함)"
    out ""
    out "적용 ${done_n}개, 실패 1개, 남음 $(( ${#pending[@]} - done_n - 1 ))개. 오류 내용은 작업 로그를 보세요."
    echo "::error::$(basename "$f") 적용 실패"
    exit 1
  fi
done
out ""
out "적용 ${done_n}개 완료."
