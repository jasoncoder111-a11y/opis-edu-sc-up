"""교차 검수 통과분 일괄 적재 (pipeline/load_passed.py): 통과한 직무만, 무효 판정 제외, 같은 내용 건너뜀."""
from __future__ import annotations

import os
from pathlib import Path

import pytest

from pipeline import load_passed as lp
from pipeline.crosscheck import ASK, FIX, PASS

EVENT = "2025-09-19_월성2호기"
VERDICTS = {"operator": PASS, "maintenance": FIX, "other": ASK}


def test_통과한_직무만_고른다(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(lp, "check_event", lambda e: (VERDICTS, []))
    assert lp.passed_modes(EVENT)[0] == ["operator"]


def test_검사_오류가_있으면_하나도_적재하지_않는다(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr(lp, "check_event", lambda e: (VERDICTS, ["operator: 검수한 파일과 지금 파일이 다름 → 다시 검수"]))
    assert lp.passed_modes(EVENT)[0] == []
    assert lp.main(["--dry-run", EVENT]) == 1
    assert "적재하지 않음" in capsys.readouterr().out


def test_적재_자료에는_통과한_직무만_있고_구조화는_없다(tmp_path: Path) -> None:
    data, problems = lp.build(EVENT, ["operator"], tmp_path)
    assert problems == [] and data is not None
    assert list(data.scenarios) == ["operator"] and data.structured is None
    assert lp.file_hash(data, "operator")


def test_미리보기는_DB_주소가_없어도_된다(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.delenv("SUPABASE_DB_URL", raising=False)
    monkeypatch.setattr(lp, "check_event", lambda e: (VERDICTS, []))
    assert lp.main(["--dry-run", EVENT]) == 0
    assert "적재할 시나리오: operator" in capsys.readouterr().out
    assert lp.main([EVENT]) == 2


@pytest.mark.skipif(not os.environ.get("PIPELINE_TEST_DB_URL"), reason="PIPELINE_TEST_DB_URL 없음 (로컬 시험 DB에서만)")
def test_DB_적재와_같은_내용_건너뜀(tmp_path: Path) -> None:
    import psycopg

    conn = psycopg.connect(os.environ["PIPELINE_TEST_DB_URL"])  # 끝에 전부 되돌린다
    try:
        def rows() -> list[tuple[str, int, str]]:
            return conn.execute(
                """select s.job_mode::text, s.version, s.status::text from public.scenarios s join public.events e on e.id = s.event_id
                   where e.source_folder = %s order by 1, 2""", (EVENT,)).fetchall()

        def run() -> list[str]:
            data, _ = lp.build(EVENT, ["operator"], tmp_path)
            assert data is not None
            return lp.load_one(conn, data)

        before = [r for r in rows() if r[0] != "operator"]
        run()
        first = rows()
        assert [r for r in first if r[0] != "operator"] == before
        assert [r[2] for r in first if r[0] == "operator"][-1] == "review"
        assert any("건너뜀" in line for line in run()) and rows() == first
        # 게시한 뒤에도 같은 내용이면 새 버전을 만들지 않는다
        conn.execute("""update public.scenarios set status = 'published' where job_mode = 'operator'
                        and event_id = (select id from public.events where source_folder = %s)""", (EVENT,))
        assert any("status=published" in line for line in run()) and len(rows()) == len(first)
    finally:
        conn.rollback()
        conn.close()
