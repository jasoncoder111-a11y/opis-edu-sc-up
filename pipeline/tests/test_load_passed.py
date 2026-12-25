"""교차 검수 통과분 일괄 적재 (pipeline/load_passed.py): 통과한 직무만, 무효 판정 제외, 같은 내용 건너뜀."""
from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

from pipeline import crosscheck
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


@pytest.mark.parametrize(("reviewer", "ok"), [
    ("GPT-6", True), ("Gemini Neon", True), ("Claude Opus 5.5", False), ("grok-4.7", False), ("모르는 모델", False), ("", False)])
def test_작성한_AI와_같은_회사가_검수했으면_게시하지_않는다(monkeypatch: pytest.MonkeyPatch, reviewer: str, ok: bool) -> None:
    monkeypatch.setattr(lp, "author_model", lambda src: "anthropic/claude-opus-5-5 · 문구 수정 xai/grok-4.7")
    monkeypatch.setattr(lp, "reviewer_models", lambda e: {"operator": reviewer})
    assert (lp.same_ai(EVENT, ["operator"]) == {}) is ok


def test_직무별_검수_모델이_파일_모델보다_우선(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    (tmp_path / f"{EVENT}.json").write_text(json.dumps(
        {"model": "GPT-6", "scenarios": [{"mode": "operator"}, {"mode": "other", "model": "Gemini"}]}), encoding="utf-8")
    monkeypatch.setattr(crosscheck, "RESULT_DIR", tmp_path)
    assert crosscheck.reviewer_models(EVENT) == {"operator": "GPT-6", "other": "Gemini"}


def test_게시하면_안_되는_경우() -> None:
    assert lp.publish_block("review", True, None) is None
    assert lp.publish_block("review", False, None)
    assert lp.publish_block("draft", True, None)
    assert lp.publish_block("review", True, "edit")


def test_미리보기에_게시할_목록과_검수_모델(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr(lp, "check_event", lambda e: (VERDICTS, []))
    monkeypatch.setattr(lp, "reviewer_models", lambda e: {"operator": "GPT-6"})
    assert lp.main(["--dry-run", "--publish", EVENT]) == 0
    assert "게시할 시나리오: operator (검수 GPT-6)" in capsys.readouterr().out


def test_사건_게시는_사건을_직접_적고_publish와_함께일_때만(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr(lp, "check_event", lambda e: (VERDICTS, []))
    monkeypatch.setattr(lp, "reviewer_models", lambda e: {"operator": "GPT-6"})
    assert lp.main(["--dry-run", "--publish", "--publish-events"]) == 2
    assert lp.main(["--dry-run", "--publish-events", EVENT]) == 2
    capsys.readouterr()
    assert lp.main(["--dry-run", "--publish", "--publish-events", EVENT]) == 0
    assert f"게시할 사건: {EVENT}" in capsys.readouterr().out
    assert lp.main(["--dry-run", "--publish", EVENT]) == 0
    assert "게시할 사건" not in capsys.readouterr().out
    monkeypatch.setattr(lp, "reviewer_models", lambda e: {"operator": "Claude"})  # 게시할 시나리오가 없으면 사건도 게시하지 않는다
    assert lp.main(["--dry-run", "--publish", "--publish-events", EVENT]) == 0
    assert "게시할 사건: 없음" in capsys.readouterr().out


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


@pytest.mark.skipif(not os.environ.get("PIPELINE_TEST_DB_URL"), reason="PIPELINE_TEST_DB_URL 없음 (로컬 시험 DB에서만)")
def test_DB_통과분_게시와_사람이_손댄_것_제외(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import psycopg

    monkeypatch.delenv("PUBLISHER_ID", raising=False)
    conn = psycopg.connect(os.environ["PIPELINE_TEST_DB_URL"])  # 끝에 전부 되돌린다
    try:
        conn.execute("update public.profiles set role = 'learner' where role = 'admin'")
        with pytest.raises(ValueError):
            lp.find_publisher(conn)
        admin = "00000000-0000-4000-8000-0000000000aa"
        # 가입 제한(초대·허용 도메인) 트리거를 지나도록 초대부터 만든다
        conn.execute("insert into public.invitations (email, role) values ('publisher@example.test', 'admin')")
        conn.execute("insert into auth.users (id, email) values (%s, 'publisher@example.test')", (admin,))
        conn.execute("update public.profiles set role = 'admin' where id = %s", (admin,))
        assert lp.find_publisher(conn) == admin

        data, _ = lp.build(EVENT, ["operator"], tmp_path)
        assert data is not None
        hashes = {"operator": lp.file_hash(data, "operator")}
        lp.load_one(conn, data)

        def latest() -> tuple[str, str, bool]:
            row = conn.execute(
                """select s.id::text, s.status, s.reviewed_at is not null from public.scenarios s join public.events e on e.id = s.event_id
                   where e.source_folder = %s and s.job_mode = 'operator' order by s.version desc limit 1""", (EVENT,)).fetchone()
            assert row
            return row

        def run(h: dict[str, str | None] = hashes) -> str:
            return "\n".join(lp.publish(conn, EVENT, h, admin, "시험 게시"))

        def human(decision: str) -> None:
            conn.execute("""insert into public.reviews (target_type, target_id, reviewer_id, decision, created_at)
                            values ('scenario', %s, %s, %s, clock_timestamp() + interval '1 second')""", (latest()[0], admin, decision))

        assert "검수한 파일과 다름" in run({"operator": "다른 지문"}) and latest()[1] == "review"
        human("edit")
        assert "사람이 손댄 기록" in run() and latest()[1] == "review"
        conn.execute("delete from public.reviews where target_id = %s", (latest()[0],))

        assert "게시함 operator" in run()
        sid, status, reviewed = latest()
        assert status == "published" and reviewed
        assert conn.execute("select count(*) from public.scenes where scenario_id = %s and status <> 'published'", (sid,)).fetchone() == (0,)
        assert conn.execute("select reviewer_id::text, decision, comment from public.reviews where target_id = %s", (sid,)).fetchall() \
            == [(admin, "approve", "시험 게시")]
        assert "이미 게시됨" in run()

        # 사람이 내리면 다시 자동으로 게시하지 않는다
        conn.execute("select public.review_scenario(%s, 'unpublish', null)", (sid,))
        conn.execute("update public.reviews set created_at = clock_timestamp() + interval '1 second' where target_id = %s and decision = 'unpublish'", (sid,))
        assert "사람이 손댄 기록" in run() and latest()[1] == "review"
    finally:
        conn.rollback()
        conn.close()


@pytest.mark.skipif(not os.environ.get("PIPELINE_TEST_DB_URL"), reason="PIPELINE_TEST_DB_URL 없음 (로컬 시험 DB에서만)")
def test_DB_게시된_시나리오가_있는_사건만_게시(tmp_path: Path) -> None:
    import psycopg

    conn = psycopg.connect(os.environ["PIPELINE_TEST_DB_URL"])  # 끝에 전부 되돌린다
    try:
        data, _ = lp.build(EVENT, ["operator"], tmp_path)
        assert data is not None
        lp.load_one(conn, data)
        conn.execute("update public.events set status = 'review'")
        conn.execute("update public.scenarios set status = 'review' where event_id = (select id from public.events where source_folder = %s)", (EVENT,))

        def published() -> list[tuple[str]]:
            return conn.execute("select source_folder from public.events where status = 'published'").fetchall()

        assert "게시된 시나리오가 없음" in lp.publish_event(conn, EVENT) and published() == []
        conn.execute("""update public.scenarios set status = 'published' where job_mode = 'operator'
                        and event_id = (select id from public.events where source_folder = %s)""", (EVENT,))
        assert "사건 게시함: review" in lp.publish_event(conn, EVENT) and published() == [(EVENT,)]
        assert "이미 게시됨" in lp.publish_event(conn, EVENT)
        assert "DB에 사건이 없음" in lp.publish_event(conn, "1900-01-01_없는호기")
    finally:
        conn.rollback()
        conn.close()
