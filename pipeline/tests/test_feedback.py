"""사람 검수 반려 사유 → 작성·개선 입력 (F-ADM-03)."""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import pytest

from pipeline.ai.fake import FakeGenerator
from pipeline.ai.port import GenerateRequest, Result
from pipeline.ai.router import Profile, Router
from pipeline.feedback import MAX_CHARS, NOTES_FILE, fetch_notes, fetch_rejected, read_notes
from pipeline.run import run_event

from .conftest import EVENT_ID, FIXED_NOW


class Recording(FakeGenerator):
    def __init__(self, model: str) -> None:
        super().__init__(model)
        self.seen: list[GenerateRequest] = []

    def generate(self, req: GenerateRequest) -> Result:
        self.seen.append(req)
        return super().generate(req)


def _router() -> tuple[Router, Recording]:
    gen = Recording("fake/generator-v1")
    return Router(profiles=[Profile("g", ("generate",), gen.model, 1, gen),
                            Profile("e", ("evaluate",), "fake/evaluator-v1", 1, FakeGenerator("fake/evaluator-v1"))],
                  sleep=lambda _s: None), gen


def test_반려_사유_파일이_없거나_깨져도_빈_값(tmp_path: Path) -> None:
    assert read_notes(tmp_path) == {}
    (tmp_path / NOTES_FILE).write_text("{깨진", encoding="utf-8")
    assert read_notes(tmp_path) == {}
    (tmp_path / NOTES_FILE).write_text(json.dumps({"operator": ["a", "", 3, "b", "c", "d"], "other": "x"}), encoding="utf-8")
    assert read_notes(tmp_path) == {"operator": ["a", "b", "c"]}


def test_반려_사유는_그_직무의_작성_입력에만_들어간다(tmp_path: Path) -> None:
    out = tmp_path / EVENT_ID
    out.mkdir()
    (out / NOTES_FILE).write_text(json.dumps({"operator": ["s2 정답이 정비원 작업이에요"]}, ensure_ascii=False), encoding="utf-8")
    router, gen = _router()
    run_event(EVENT_ID, router, tmp_path, now=lambda: FIXED_NOW, job_modes=("operator", "maintenance"))
    author = [r for r in gen.seen if r.task in ("author_outline", "author_scene")]
    mine = [r for r in author if r.payload["job_mode"] == "operator"]
    assert mine and all(r.payload["reviewer_notes"] == ["s2 정답이 정비원 작업이에요"] and "정비원 작업이에요" in r.prompt for r in mine)
    assert all("reviewer_notes" not in r.payload for r in author if r.payload["job_mode"] == "maintenance")


def test_반려_사유가_없으면_입력이_그대로다(tmp_path: Path) -> None:
    """사유가 없을 때 키를 넣지 않아야 프롬프트(응답 캐시 키)가 바뀌지 않는다."""
    router, gen = _router()
    run_event(EVENT_ID, router, tmp_path, now=lambda: FIXED_NOW, job_modes=("operator",))
    assert gen.seen and all("reviewer_notes" not in r.payload for r in gen.seen)


DB_URL = os.environ.get("PIPELINE_TEST_DB_URL")


@pytest.mark.skipif(not DB_URL, reason="PIPELINE_TEST_DB_URL 없음 (로컬 시험 DB에서만)")
def test_게시되지_않은_시나리오의_반려_사유만_최근_것부터_가져온다() -> None:
    import psycopg

    assert DB_URL
    conn = psycopg.connect(DB_URL)  # 끝에 전부 되돌린다
    try:
        with conn.cursor() as cur:
            cur.execute("select id from public.events where source_folder = %s", (EVENT_ID,))
            (event,) = cur.fetchone()
            cur.execute("insert into public.allowed_email_domains (domain) values ('example.com') on conflict do nothing")
            cur.execute("insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000fb', 'fb@example.com') on conflict do nothing")
            ids: dict[str, Any] = {}
            for key, mode, status, version in (("op", "operator", "draft", 91), ("ma", "maintenance", "published", 91)):
                cur.execute("""insert into public.scenarios (event_id, job_mode, title, version, status)
                               values (%s, %s, '반려 사유 테스트', %s, %s) returning id""", (event, mode, version, status))
                (ids[key],) = cur.fetchone()
            rows = [(ids["op"], "request_changes", "첫 사유", "2026-12-01"), (ids["op"], "request_changes", "  둘째\n사유  " + "가" * 600, "2026-12-02"),
                    (ids["op"], "request_changes", "   ", "2026-12-03"),
                    # 승인 전 사유는 이미 해결된 것: 게시본이 초안으로 내려와도 다시 가져오지 않는다
                    (ids["op"], "request_changes", "승인 전 옛 사유", "2026-11-29"), (ids["op"], "approve", "승인 메모", "2026-11-30"),
                    (ids["ma"], "request_changes", "게시본의 옛 사유", "2026-12-05")]
            for target, decision, comment, at in rows:
                cur.execute("""insert into public.reviews (target_type, target_id, reviewer_id, decision, comment, created_at)
                               values ('scenario', %s, '00000000-0000-0000-0000-0000000000fb', %s, %s, %s)""", (target, decision, comment, at))
        notes = fetch_notes(conn, EVENT_ID)
        assert list(notes) == ["operator"] and len(notes["operator"]) == 2
        assert notes["operator"][0].startswith("둘째 사유 가") and len(notes["operator"][0]) == MAX_CHARS
        assert notes["operator"][1] == "첫 사유"
        # 전체 목록: 반려된 채 남은 것만. 새 버전이 생기거나 다시 적재(review)되면 빠진다
        assert fetch_rejected(conn)[EVENT_ID] == {"operator": notes["operator"]}
        with conn.cursor() as cur:
            cur.execute("update public.scenarios set status = 'review' where id = %s", (ids["op"],))
        assert EVENT_ID not in fetch_rejected(conn)
        with conn.cursor() as cur:
            cur.execute("update public.scenarios set status = 'draft' where id = %s", (ids["op"],))
            cur.execute("""insert into public.scenarios (event_id, job_mode, title, version, status)
                           values (%s, 'operator', '새 버전', 92, 'review')""", (event,))
        assert EVENT_ID not in fetch_rejected(conn)
    finally:
        conn.rollback()
        conn.close()
