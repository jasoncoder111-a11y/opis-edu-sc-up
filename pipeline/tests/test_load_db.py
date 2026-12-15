"""DB 적재 통합 테스트: 로컬 시험 DB(마이그레이션+시드 적용)에 실제로 적재해 본다.

PIPELINE_TEST_DB_URL이 있을 때만 돈다 (scripts/db-test.sh가 DB_TEST_PYTEST=1일 때 넘긴다).
운영 DB에는 절대 연결하지 않는다: 모든 쓰기는 트랜잭션 안에서 하고 끝에 되돌린다.
"""
from __future__ import annotations

import os
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from pipeline.ai.profiles import fake_router
from pipeline.load import load, read_output
from pipeline.run import run_event

from .conftest import EVENT_ID, FIXED_NOW

DB_URL = os.environ.get("PIPELINE_TEST_DB_URL")
pytestmark = pytest.mark.skipif(not DB_URL, reason="PIPELINE_TEST_DB_URL 없음 (로컬 시험 DB에서만)")


@pytest.fixture(scope="module")
def out_dir(tmp_path_factory: pytest.TempPathFactory) -> Path:
    tmp = tmp_path_factory.mktemp("load")
    run_event(EVENT_ID, fake_router(), tmp, now=lambda: FIXED_NOW, job_modes=("operator", "maintenance"))
    return tmp / EVENT_ID


@pytest.fixture
def conn() -> Iterator[Any]:
    import psycopg

    assert DB_URL
    c = psycopg.connect(DB_URL)  # autocommit 아님 → load()의 transaction()은 savepoint, 끝에 전부 되돌린다
    try:
        yield c
    finally:
        c.rollback()
        c.close()


def _one(conn: Any, sql: str, *args: Any) -> Any:
    with conn.cursor() as cur:
        cur.execute(sql, args)
        return cur.fetchone()


def _scenarios(conn: Any, mode: str) -> list[tuple[Any, ...]]:
    with conn.cursor() as cur:
        cur.execute(
            """select s.id, s.version, s.status, s.qa_status from public.scenarios s join public.events e on e.id = s.event_id
               where e.source_folder = %s and s.job_mode = %s order by s.version""", (EVENT_ID, mode))
        return cur.fetchall()


def test_적재_재적재_게시본_보호(conn: Any, out_dir: Path) -> None:
    data = read_output(out_dir)
    log = load(conn, data)
    assert any("시나리오 operator" in line for line in log)

    [(sid, version, status, qa)] = _scenarios(conn, "operator")
    assert (version, status, qa) == (1, "review", "passed")
    n_scenes, n_choices, n_evidence = _one(conn, """
        select count(distinct sc.id), count(c.id), count(c.id) filter (where cardinality(c.evidence) > 0)
        from public.scenes sc join public.choices c on c.scene_id = sc.id where sc.scenario_id = %s""", sid)
    assert n_scenes == len(data.scenarios["operator"]["scenes"]) and n_choices > n_scenes and n_evidence > 0
    assert _one(conn, "select count(*) from public.scenes where scenario_id = %s and status <> 'review'", sid)[0] == 0
    assert _one(conn, "select count(*), bool_and(generator_model is not null) from public.qa_runs where target_type = 'scenario' and target_id = %s", sid) == (1, True)
    assert _one(conn, "select count(*) from public.ai_provenance where target_type = 'scenario' and target_id = %s", sid)[0] == 1
    # 구조화: 타임라인 등이 검수 대기로, 사건은 비어 있던 열만 채워지고 게시 상태는 그대로
    assert _one(conn, "select count(*) > 0 from public.timeline_items t join public.events e on e.id = t.event_id where e.source_folder = %s and t.status = 'review'", EVENT_ID)[0]
    assert _one(conn, "select status, report_no is not null from public.events where source_folder = %s", EVENT_ID) == ("published", True)

    # 재적재: 같은 행(id·version)을 교체, 중복 없음
    load(conn, data)
    assert _scenarios(conn, "operator") == [(sid, 1, "review", "passed")]
    assert _one(conn, "select count(*) from public.qa_runs where target_id = %s", sid)[0] == 1
    assert _one(conn, "select count(*) from public.scenes where scenario_id = %s", sid)[0] == n_scenes

    # 사람이 게시한 뒤 재적재: 게시본은 그대로, 새 버전 v2가 검수 대기로 추가
    with conn.cursor() as cur:
        cur.execute("update public.scenarios set status = 'published', reviewed_at = now() where id = %s", (sid,))
        cur.execute("update public.scenes set status = 'published' where scenario_id = %s", (sid,))
        cur.execute("insert into public.allowed_email_domains (domain) values ('example.com') on conflict do nothing")
        cur.execute("insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ee', 'loadtest@example.com') on conflict do nothing")
        cur.execute("""insert into public.reviews (target_type, target_id, reviewer_id, decision)
                       values ('scenario', %s, '00000000-0000-0000-0000-0000000000ee', 'approve')""", (sid,))
        cur.execute("update public.timeline_items set status = 'published' where event_id = (select id from public.events where source_folder = %s)", (EVENT_ID,))
    log = load(conn, data)
    rows = _scenarios(conn, "operator")
    assert [(r[1], r[2]) for r in rows] == [(1, "published"), (2, "review")] and rows[0][0] == sid
    assert _one(conn, "select count(*) from public.scenes where scenario_id = %s and status = 'published'", sid)[0] == n_scenes
    assert _one(conn, "select count(*) from public.qa_runs where target_id = %s", sid)[0] == 1  # 게시본 기록도 그대로
    assert any("timeline_items: 게시된 행이 있어 건너뜀" in line for line in log)
    # 구조화 출처·검수 기록: 타임라인이 게시된 동안은 재적재가 지우거나 바꾸지 않는다 (ⓘ 패널이 게시 내용 아래에 보여 줌)
    event_uuid = _one(conn, "select id from public.events where source_folder = %s", EVENT_ID)[0]
    with conn.cursor() as cur:
        cur.execute("update public.ai_provenance set model = 'published/model' where target_type = 'event_structure' and target_id = %s", (event_uuid,))
        cur.execute("update public.qa_runs set feedback = '게시 때 기록' where target_type = 'event_structure' and target_id = %s", (event_uuid,))
    log = load(conn, data)
    assert _one(conn, "select count(*), min(model) from public.ai_provenance where target_type = 'event_structure' and target_id = %s", event_uuid) == (1, "published/model")
    assert _one(conn, "select bool_and(feedback = '게시 때 기록') from public.qa_runs where target_type = 'event_structure' and target_id = %s", event_uuid)[0]
    assert any("출처·검수 기록을 바꾸지 않음" in line for line in log)
