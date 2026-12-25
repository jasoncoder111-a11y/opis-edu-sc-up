"""교차 검수를 통과한 시나리오만 한 번에 적재하고, --publish면 게시까지 한다 (T7.3, docs/15_AI교차검수.md 1절 4).

사용: python -m pipeline.load_passed [--dry-run] [--publish [--publish-events]] [사건 …]     사건을 비우면 content/crosscheck/의 모든 결과

사건마다 교차 검수 결과를 다시 검사하고(crosscheck.check_event: 검수 뒤 바뀐 파일이면 무효),
콘텐츠 규칙 검사(경고도 실패)를 거친 뒤 판정이 `통과`인 직무만 적재한다.
- 구조화는 교차 검수 대상이 아니라 건드리지 않는다.
- DB 최신 버전이 같은 파일로 만든 것이면 건너뛴다 (게시본이 있을 때 같은 내용의 새 버전이 쌓이지 않게).
- --publish가 없으면 검수 대기로만 넣는다.
- --publish(KO 결정 12-24): 사람이 load-passed.yml의 production 승인을 한 번 하면 통과분을 모두 게시한다. 관리 화면과 같은
  DB 함수 review_scenario로 게시해 기록(reviews)이 남는다. 다음은 게시하지 않고 이유를 출력한다 (publish_block).
  · 작성한 AI와 검수한 AI가 같은 회사이거나 이름으로 알 수 없음
  · DB 최신 버전이 검수한 파일과 다르거나 검수 대기가 아님
  · 적재한 뒤 사람이 고치거나 반려하거나 내림
- --publish-events(KO 결정 12-25): 게시된 시나리오가 있는 사건도 게시해 학습자에게 보이게 한다. 사건 상태에는 누가 내렸는지
  기록이 없어, 내린 사건을 실수로 다시 게시하지 않도록 사건 ID를 직접 적었을 때만 된다.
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
from .crosscheck import PASS, RESULT_DIR, check_event, reviewer_models, vendors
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


def _authored(prompt_version: str) -> str | None:
    """DB 출처 기록에 남은 원본 파일 지문"""
    try:
        return json.loads(prompt_version).get("authored")
    except (ValueError, AttributeError):  # 다른 경로로 만든 기록
        return None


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
    saved = _authored(row[1])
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


def same_ai(event: str, modes: list[str]) -> dict[str, str]:
    """작성한 AI와 다른 AI가 검수했다고 볼 수 없어 게시하면 안 되는 직무 → 이유"""
    author = author_model(AUTHORED_DIR / load_event(event).id)
    models = reviewer_models(event)
    out = {}
    for m in modes:
        got = vendors(models.get(m, ""))
        if not got or not vendors(author) or got & vendors(author):
            out[m] = f"작성한 AI와 다른 AI가 검수했는지 확인할 수 없음 (작성 {author} / 검수 {models.get(m) or '없음'})"
    return out


def find_publisher(conn: Any) -> str:
    """게시 기록(reviews.reviewer_id)에 남길 계정. PUBLISHER_ID가 있으면 그 스태프, 없으면 하나뿐인 관리자."""
    wanted = os.environ.get("PUBLISHER_ID", "").strip()
    with conn.cursor() as cur:
        if wanted:
            cur.execute("select id from public.profiles where id::text = %s and role in ('reviewer', 'admin')", (wanted.lower(),))
        else:
            cur.execute("select id from public.profiles where role = 'admin'")
        rows = cur.fetchall()
    if len(rows) != 1:
        raise ValueError("PUBLISHER_ID가 검수자·관리자 계정이 아닙니다" if wanted
                         else f"관리자 계정이 {len(rows)}개라 게시한 사람을 정할 수 없습니다. PUBLISHER_ID를 넣어 주세요")
    return str(rows[0][0])


def publish_block(status: str, same_file: bool, touched: str | None) -> str | None:
    """게시하면 안 되는 이유. 없으면 None"""
    if not same_file:
        return "DB 최신 버전이 검수한 파일과 다름"
    if status != "review":
        return f"검수 대기가 아님 (status={status})"
    if touched:
        return f"적재한 뒤 사람이 손댄 기록이 있음 ({touched}) → /admin/scenarios에서 확인"
    return None


def publish(conn: Any, event: str, hashes: dict[str, str | None], publisher: str, note: str) -> list[str]:
    """검수한 파일과 같은 검수 대기 시나리오를 게시한다 (사건마다 한 트랜잭션)."""
    log = []
    with conn.transaction(), conn.cursor() as cur:
        # review_scenario는 auth.uid()로 스태프인지 검사하고 기록한다. 이 트랜잭션에서만 게시자로 둔다.
        cur.execute("select set_config('request.jwt.claim.sub', %s, true), set_config('request.jwt.claims', %s, true)",
                    (publisher, json.dumps({"sub": publisher, "role": "authenticated"})))
        for mode, wanted in hashes.items():
            cur.execute(
                """select s.id, s.version, s.status, e.status, p.prompt_version,
                          (select r.decision from public.reviews r
                           where r.target_type = 'scenario' and r.target_id = s.id
                             and r.decision in ('edit', 'request_changes', 'unpublish') and r.created_at >= p.generated_at
                           order by r.created_at desc limit 1)
                   from public.scenarios s join public.events e on e.id = s.event_id
                   left join public.ai_provenance p on p.target_type = 'scenario' and p.target_id = s.id
                   where e.source_folder = %s and s.job_mode = %s order by s.version desc limit 1 for update of s""",
                (event, mode),
            )
            row = cur.fetchone()
            if not row:
                log.append(f"게시 안 함 {mode}: DB에 시나리오가 없음")
                continue
            sid, version, status, event_status, saved, touched = row
            if status == "published" and saved and _authored(saved) == wanted:
                log.append(f"게시 {mode}: 이미 게시됨 v{version}")
                continue
            why = publish_block(status, bool(wanted and saved and _authored(saved) == wanted), touched)
            if why:
                log.append(f"게시 안 함 {mode}: {why}")
                continue
            cur.execute("select public.review_scenario(%s, 'publish', %s)", (sid, note))
            hidden = "" if event_status == "published" else " (사건이 아직 게시 전이라 학습자에게는 사건을 게시한 뒤 보임)"
            log.append(f"게시함 {mode}: v{version}{hidden}")
    return log


def publish_event(conn: Any, event: str) -> str:
    """게시된 시나리오가 있는 사건을 게시한다 (관리 화면 /admin/events의 게시와 같은 값만 바꾼다)."""
    with conn.transaction(), conn.cursor() as cur:
        cur.execute(
            """select e.id, e.status, exists (select 1 from public.scenarios s where s.event_id = e.id and s.status = 'published')
               from public.events e where e.source_folder = %s for update""", (event,))
        row = cur.fetchone()
        if not row:
            return "사건 게시 안 함: DB에 사건이 없음"
        event_id, status, has_published = row
        if status == "published":
            return "사건: 이미 게시됨"
        if not has_published:
            return "사건 게시 안 함: 게시된 시나리오가 없음"
        cur.execute("update public.events set status = 'published' where id = %s", (event_id,))
        return f"사건 게시함: {status} → published"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.load_passed", description="교차 검수를 통과한 시나리오만 적재 (--publish면 게시까지)")
    ap.add_argument("events", nargs="*", help="사건 ID (비우면 검수 결과가 있는 모든 사건)")
    ap.add_argument("--dry-run", action="store_true", help="DB에 접속하지 않고 적재할 목록만 보여 줌")
    ap.add_argument("--publish", action="store_true", help="적재한 뒤 통과분을 게시까지 함")
    ap.add_argument("--publish-events", action="store_true", help="게시된 시나리오가 있는 사건도 게시 (--publish와 사건 ID 필요)")
    args = ap.parse_args(argv)
    if args.publish_events and not (args.publish and args.events):
        print("오류: 사건까지 게시하려면 --publish와 사건 ID를 함께 적어야 합니다", file=sys.stderr)
        return 2
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    events = args.events or sorted(unicodedata.normalize("NFC", p.stem) for p in RESULT_DIR.glob("*.json"))
    url = os.environ.get("SUPABASE_DB_URL", "").strip()
    if not args.dry_run and not url:
        print("오류: SUPABASE_DB_URL이 없습니다", file=sys.stderr)
        return 2

    total = failed = published = opened = 0
    conn = publisher = None
    note = os.environ.get("PUBLISH_NOTE", "").strip() or "AI 교차 검수 통과분 일괄 게시"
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
            blocked = same_ai(event, modes) if args.publish else {}
            for m, why in blocked.items():
                print(f"  게시 안 함 {m}: {why}")
            if args.dry_run:
                print(f"  적재할 시나리오: {', '.join(modes)}")
                if args.publish:
                    models = reviewer_models(event)
                    print("  게시할 시나리오: " + (", ".join(f"{m} (검수 {models[m]})" for m in modes if m not in blocked) or "없음"))
                if args.publish_events:
                    print("  게시할 사건: " + (event if len(blocked) < len(modes) else "없음 (게시할 시나리오 없음)"))
                continue
            import psycopg  # 적재할 때만 필요

            try:
                conn = conn or psycopg.connect(url, autocommit=True, connect_timeout=20, application_name="opis-edu-load-passed")
                if args.publish and publisher is None:
                    try:
                        publisher = find_publisher(conn)
                    except ValueError as e:  # 아무것도 적재하기 전에 멈춘다
                        print(f"오류: {e}", file=sys.stderr)
                        return 2
                hashes = {m: file_hash(data, m) for m in modes if m not in blocked}
                for line in load_one(conn, data):
                    print(f"  {line}")
                if publisher:
                    for line in publish(conn, event, hashes, publisher, note):
                        print(f"  {line}")
                        published += line.startswith("게시함 ")
                if args.publish_events:
                    line = publish_event(conn, event)
                    print(f"  {line}")
                    opened += line.startswith("사건 게시함")
            except psycopg.Error as e:  # 연결 문자열이 메시지에 섞이지 않게 종류만 출력
                failed += 1
                print(f"  DB 적재·게시 실패: {type(e).__name__} (sqlstate {getattr(e, 'sqlstate', None)})")
                if conn is not None and conn.closed:
                    conn = None
    finally:
        if conn is not None:
            conn.close()
    print(f"합계: 사건 {len(events)}건 · 통과한 시나리오 {total}개 · 문제 있는 사건 {failed}건"
          + (f" · 새로 게시 {published}개" if args.publish and not args.dry_run else "")
          + (f" · 새로 게시한 사건 {opened}건" if args.publish_events and not args.dry_run else ""))
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
