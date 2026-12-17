"""교차 검수를 통과한 시나리오만 한 번에 적재한다 (T7.3, docs/15_AI교차검수.md 1절 4).

사용: python -m pipeline.load_passed [--dry-run] [사건 …]     사건을 비우면 content/crosscheck/의 모든 결과

사건마다 교차 검수 결과를 다시 검사하고(crosscheck.check_event: 검수 뒤 바뀐 파일이면 무효),
콘텐츠 규칙 검사(경고도 실패)를 거친 뒤 판정이 `통과`인 직무만 적재한다.
- 구조화는 교차 검수 대상이 아니라 건드리지 않는다.
- DB 최신 버전이 같은 파일로 만든 것이면 건너뛴다 (게시본이 있을 때 같은 내용의 새 버전이 쌓이지 않게).
- 검수 대기로만 넣는다. 게시는 사람이 /admin/scenarios에서 한다.
사건마다 한 트랜잭션이다. 하나가 실패해도 나머지는 계속하고 종료 코드 1로 끝난다.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
import unicodedata
from pathlib import Path
from typing import Any

from .authored import AUTHORED_DIR, author_model, check_items, write_output
from .config import load_event
from .crosscheck import PASS, RESULT_DIR, check_event
from .load import RunOutput, load, read_output
from .parse import parse_event
from .qa.loop import utc_now


def passed_modes(event: str) -> tuple[list[str], dict[str, str], list[str]]:
    """(적재할 직무, 직무별 판정, 문제). 검사 오류가 하나라도 있으면 그 사건은 적재하지 않는다."""
    verdicts, problems = check_event(event)
    return ([] if problems else [m for m, v in verdicts.items() if v == PASS]), verdicts, problems


def build(event: str, modes: list[str], tmp: Path) -> tuple[RunOutput | None, list[str]]:
    """규칙 검사 뒤 통과한 직무만 담은 적재 자료. 문제가 있으면 (None, 문제)."""
    ref = load_event(event)
    parsed = parse_event(ref)
    src = AUTHORED_DIR / ref.id
    items = check_items(ref, src, parsed)
    bad = [f"{it.job_mode or '구조화'}: {p}" for it in items if it.job_mode in (None, *modes) for p in [*it.problems, *it.warnings]]
    if bad:
        return None, bad
    write_output(items, parsed, tmp / ref.id, author_model(src), utc_now())
    data = read_output(tmp / ref.id)
    data.structured = None
    data.scenarios = {m: a for m, a in data.scenarios.items() if m in modes}
    return data, []


def file_hash(data: RunOutput, mode: str) -> str | None:
    """authored.provenance가 남기는 원본 파일 지문"""
    target = data.scenarios[mode]["id"]
    return next((p["prompt_version"].get("authored") for p in data.provenance if p.get("target_id") == target), None)


def same_as_latest(conn: Any, data: RunOutput, mode: str) -> str | None:
    """DB 최신 버전이 같은 파일로 만든 것이면 그 상태(review·published…), 아니면 None"""
    with conn.cursor() as cur:
        cur.execute(
            """select s.status, (select p.prompt_version from public.ai_provenance p
                                 where p.target_type = 'scenario' and p.target_id = s.id limit 1)
               from public.scenarios s join public.events e on e.id = s.event_id
               where e.source_folder = %s and s.job_mode = %s order by s.version desc limit 1""",
            (data.event_id, mode),
        )
        row = cur.fetchone()
    if not row or not row[1]:
        return None
    try:
        saved = json.loads(row[1]).get("authored")
    except (ValueError, AttributeError):  # 다른 경로로 만든 기록
        return None
    return str(row[0]) if saved and saved == file_hash(data, mode) else None


def load_one(conn: Any, data: RunOutput) -> list[str]:
    log = []
    for mode in list(data.scenarios):
        status = same_as_latest(conn, data, mode)
        if status:
            log.append(f"시나리오 {mode}: 이미 같은 내용이 있어 건너뜀 (status={status})")
            del data.scenarios[mode]
    if data.scenarios:
        log += [line for line in load(conn, data) if not line.startswith("구조화")]
    return log


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.load_passed", description="교차 검수를 통과한 시나리오만 검수 대기로 적재")
    ap.add_argument("events", nargs="*", help="사건 ID (비우면 검수 결과가 있는 모든 사건)")
    ap.add_argument("--dry-run", action="store_true", help="DB에 접속하지 않고 적재할 목록만 보여 줌")
    args = ap.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    events = args.events or sorted(unicodedata.normalize("NFC", p.stem) for p in RESULT_DIR.glob("*.json"))
    url = os.environ.get("SUPABASE_DB_URL", "").strip()
    if not args.dry_run and not url:
        print("오류: SUPABASE_DB_URL이 없습니다", file=sys.stderr)
        return 2

    total = failed = 0
    conn = None
    try:
        for event in events:
            modes, verdicts, problems = passed_modes(event)
            print(f"[{event}] " + (", ".join(f"{m}={v}" for m, v in verdicts.items()) or "판정 없음"))
            data = None
            if modes:
                with tempfile.TemporaryDirectory() as tmp:
                    data, problems = build(event, modes, Path(tmp))
            if problems:
                failed += 1
                for p in problems[:10]:
                    print(f"  문제: {p}")
                print("  → 이 사건은 적재하지 않음")
                continue
            if data is None:
                print("  통과한 시나리오 없음")
                continue
            total += len(modes)
            if args.dry_run:
                print(f"  적재할 시나리오: {', '.join(modes)}")
                continue
            import psycopg  # 적재할 때만 필요

            try:
                conn = conn or psycopg.connect(url, autocommit=True, connect_timeout=20, application_name="opis-edu-load-passed")
                for line in load_one(conn, data):
                    print(f"  {line}")
            except psycopg.Error as e:  # 연결 문자열이 메시지에 섞이지 않게 종류만 출력
                failed += 1
                print(f"  DB 적재 실패: {type(e).__name__} (sqlstate {getattr(e, 'sqlstate', None)})")
                if conn is not None and conn.closed:
                    conn = None
    finally:
        if conn is not None:
            conn.close()
    print(f"합계: 사건 {len(events)}건 · 통과한 시나리오 {total}개 · 문제 있는 사건 {failed}건")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
