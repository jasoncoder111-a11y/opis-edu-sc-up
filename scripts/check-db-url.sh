#!/usr/bin/env bash
# SUPABASE_DB_URL 모양만 검사한다. 값 자체는 절대 출력하지 않는다.
# 통과: 0, 형식 문제: 1 (::error::로 무엇을 고칠지 알려 줌)
set -u
v="${SUPABASE_DB_URL:-}"
problems=()
case "$v" in
  postgresql://*|postgres://*) ;;
  *) problems+=("postgresql:// 로 시작하지 않음 (Supabase Connect → Session pooler의 URI 전체를 넣어야 함)") ;;
esac
case "$v" in *'"'*|*"'"*) problems+=("따옴표가 들어 있음") ;; esac
case "$v" in *' '*|*$'\t'*|*$'\n'*|*$'\r'*) problems+=("공백이나 줄바꿈이 들어 있음") ;; esac
case "$v" in *YOUR-PASSWORD*) problems+=("[YOUR-PASSWORD] 자리를 실제 비밀번호로 바꾸지 않음") ;; esac
case "$v" in psql*) problems+=("앞에 psql 명령이 붙어 있음") ;; esac
if [ "${#problems[@]}" -gt 0 ]; then
  for p in "${problems[@]}"; do echo "::error::SUPABASE_DB_URL 형식 문제: $p"; done
  echo "::error::값 길이 ${#v}자. GitHub Settings → Secrets and variables → Actions → SUPABASE_DB_URL을 다시 넣어 주세요."
  exit 1
fi
echo "SUPABASE_DB_URL 형식 확인: 통과"
