"""사람 검수 반려 사유를 다음 작성·개선 입력으로 가져온다 (03_PRD F-ADM-03, 04_TRD 6-1 refine 입력).

사용: python -m pipeline.feedback --event 2025-09-19_월성2호기 [--out pipeline/out]
      python -m pipeline.feedback --all    # 다시 고칠 반려 시나리오 전체 → pipeline/out/rejected.json
연결: SUPABASE_DB_URL (pipeline.load와 같다). 없으면 안내만 출력하고 종료 코드 0.

/admin/scenarios에서 반려하면 reviews(decision='request_changes', comment)에 사유가 남는다.
그 사건의 **아직 게시되지 않은** 시나리오에 달린 사유를 직무별로 최근 것부터 모아
pipeline/out/<사건ID>/reviewer_notes.json 에 쓴다. run_event가 이 파일을 읽어 `reviewer_notes`로 프롬프트에 넣는다.
--all은 지금 반려 상태인(고쳐서 다시 적재하면 빠진다) 시나리오를 사건·직무별 사유와 함께 한 파일로 모은다.
content/authored를 고치는 사람·AI가 무엇을 고칠지 이 파일(또는 /admin/scenarios의 초안·반려 목록)에서 바로 읽는다.
읽기만 한다 (DB를 바꾸지 않는다). 사유 글은 AI 제공자에게 전달되므로 개인정보를 적지 않는다.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

from .config import DEFAULT_OUT_DIR

NOTES_FILE = "reviewer_notes.json"
REJECTED_FILE = "rejected.json"
MAX_NOTES = 3  # 직무당 최근 반려 사유 수
MAX_CHARS = 500


def fetch_notes(conn: Any, event_id: str) -> dict[str, list[str]]:
    """직무 → 반려 사유(최근 것부터, 같은 글은 한 번만)."""
    with conn.cursor() as cur:
        cur.execute(
            """select s.job_mode, r.comment
               from public.reviews r
               join public.scenarios s on s.id = r.target_id
               join public.events e on e.id = s.event_id
               where r.target_type = 'scenario' and r.decision = 'request_changes'
                 and e.source_folder = %s and s.status <> 'published'
                 and nullif(btrim(r.comment), '') is not null
                 -- 반려 뒤에 승인(게시)된 적이 있으면 그 사유는 이미 해결된 것이다. 게시본이 새 판에 밀려
                 -- 초안으로 내려오거나 게시를 내려도 옛 사유가 다음 작성에 되살아나지 않게 한다.
                 and r.created_at > coalesce(
                   (select max(a.created_at) from public.reviews a
                    where a.target_type = 'scenario' and a.target_id = s.id and a.decision = 'approve'),
                   '-infinity'::timestamptz)
               order by r.created_at desc""",
            (event_id,),
        )
        rows = cur.fetchall()
    out: dict[str, list[str]] = {}
    for mode, comment in rows:
        note = " ".join(str(comment).split())[:MAX_CHARS]
        notes = out.setdefault(str(mode), [])
        if note not in notes and len(notes) < MAX_NOTES:
            notes.append(note)
    return out


def fetch_rejected(conn: Any) -> dict[str, dict[str, list[str]]]:
    """사건 ID → 직무 → 반려 사유. 반려된 채 남은 시나리오만 (재적재하면 status가 바뀌고, 새 버전이 있으면 이미 고친 것이다)."""
    with conn.cursor() as cur:
        cur.execute(
            """select e.source_folder, s.job_mode
               from public.scenarios s
               join public.events e on e.id = s.event_id
               where s.status = 'draft' and e.source_folder is not null
                 and (select r.decision from public.reviews r
                      where r.target_type = 'scenario' and r.target_id = s.id and r.decision in ('request_changes', 'approve')
                      order by r.created_at desc limit 1) = 'request_changes'
                 and not exists (select 1 from public.scenarios n
                                 where n.event_id = s.event_id and n.job_mode = s.job_mode and n.version > s.version)
               order by e.source_folder, s.job_mode""")
        rows = cur.fetchall()
    out: dict[str, dict[str, list[str]]] = {}
    notes: dict[str, dict[str, list[str]]] = {}
    for event_id, mode in rows:
        if event_id not in notes:
            notes[event_id] = fetch_notes(conn, event_id)
        out.setdefault(event_id, {})[mode] = notes[event_id].get(mode, [])
    return out


def read_notes(out: Path) -> dict[str, list[str]]:
    """실행 폴더의 반려 사유 파일. 없거나 모양이 다르면 빈 값 (작성은 그대로 진행한다)."""
    path = out / NOTES_FILE
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(data, dict):
        return {}
    return {str(k): [str(x) for x in v if isinstance(x, str) and x.strip()][:MAX_NOTES]
            for k, v in data.items() if isinstance(v, list)}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.feedback", description="사람 검수 반려 사유 가져오기 (읽기만)")
    which = ap.add_mutually_exclusive_group(required=True)
    which.add_argument("--event")
    which.add_argument("--all", action="store_true", help="반려된 시나리오 전체를 rejected.json으로")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT_DIR)
    args = ap.parse_args(argv)
    url = os.environ.get("SUPABASE_DB_URL", "").strip()
    if not url:
        print("::notice::SUPABASE_DB_URL이 없어 반려 사유를 가져오지 않습니다.")
        return 0
    import psycopg

    try:
        with psycopg.connect(url, autocommit=True, connect_timeout=20, application_name="opis-edu-pipeline-feedback") as conn:
            conn.read_only = True
            notes = {} if args.all else fetch_notes(conn, args.event)
            rejected = fetch_rejected(conn) if args.all else {}
    except psycopg.Error as e:
        print(f"반려 사유 조회 실패: {type(e).__name__} (sqlstate {getattr(e, 'sqlstate', None)})", file=sys.stderr)
        return 1
    if args.all:
        args.out.mkdir(parents=True, exist_ok=True)
        path = args.out / REJECTED_FILE
        path.write_text(json.dumps(rejected, ensure_ascii=False, indent=2), encoding="utf-8")
        for event_id, modes in rejected.items():  # 사유 본문은 로그에 남기지 않는다
            print(f"[{event_id}] 반려: {', '.join(modes)}")
        print(f"반려된 시나리오 {sum(len(m) for m in rejected.values())}건 → {path}")
        return 0
    target = args.out / args.event
    target.mkdir(parents=True, exist_ok=True)
    (target / NOTES_FILE).write_text(json.dumps(notes, ensure_ascii=False, indent=2), encoding="utf-8")
    counts = ", ".join(f"{m} {len(v)}건" for m, v in sorted(notes.items())) or "없음"
    print(f"[{args.event}] 반려 사유: {counts}")  # 사유 본문은 로그에 남기지 않는다
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
