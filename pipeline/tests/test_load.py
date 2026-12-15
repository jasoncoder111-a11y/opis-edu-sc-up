"""DB 적재(pipeline/load.py) 행 매핑·계획 단위 테스트 (DB 없이)."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from pipeline.load import (
    ExistingScenario,
    RunOutput,
    citation_json,
    event_fill,
    load,
    main,
    occurred_at,
    plan_scenario,
    provenance_row,
    qa_run_row,
    read_output,
    scenario_row,
    scenario_status,
    scene_rows,
    structure_rows,
)

APP = {
    "id": "2025-09-19_월성2호기-operator",
    "eventId": "2025-09-19_월성2호기",
    "jobMode": "operator",
    "title": "운전원 시나리오",
    "summary": "요약",
    "difficulty": 9,
    "status": "draft",
    "qaStatus": "needs_attention",
    "isSample": False,
    "causeChain": ["원인 1", "원인 2"],
    "lessons": ["교훈"],
    "scenes": [
        {
            "id": "s2", "seq": 2, "clockLabel": "19:30", "narrative": "둘째", "visibleInfo": ["b"], "question": "",
            "choices": [{"id": "s2a", "label": "A", "isBest": True, "outcomeText": "o", "whyPlausible": "w",
                         "missedCues": "m", "correctAction": "c", "citations": [{"document": "grade", "page": 2}]}],
        },
        {
            "id": "s1", "seq": 1, "clockLabel": "18:00", "narrative": "첫째", "visibleInfo": ["a", "b"], "question": "무엇을?",
            "choices": [
                {"id": "s1a", "label": "A", "isBest": False, "outcomeText": "o", "whyPlausible": "w", "missedCues": "m",
                 "correctAction": "c", "citations": [{"document": "investigation", "section": "2.2", "page": 6}]},
                {"id": "s1b", "label": "B", "isBest": True, "outcomeText": "o", "whyPlausible": "w", "missedCues": "m",
                 "correctAction": "c", "citations": []},
            ],
        },
    ],
}


@pytest.mark.parametrize(("qa", "status"), [("passed", "review"), ("needs_attention", "review"), ("pending", "draft"), (None, "draft")])
def test_상태_정하기(qa: str | None, status: str) -> None:
    assert scenario_status(qa) == status


def test_계획_새_시나리오() -> None:
    plan = plan_scenario([])
    assert (plan.action, plan.scenario_id, plan.version) == ("insert", None, 1)


def test_계획_미게시_초안은_제자리_교체() -> None:
    plan = plan_scenario([ExistingScenario("a", 1, "draft", False), ExistingScenario("b", 2, "review", False)])
    assert (plan.action, plan.scenario_id, plan.version) == ("replace", "b", 2)


def test_계획_게시본은_건드리지_않고_새_버전() -> None:
    plan = plan_scenario([ExistingScenario("p", 3, "published", True)])
    assert (plan.action, plan.scenario_id, plan.version) == ("insert", None, 4)
    assert "게시본" in plan.note


def test_계획_게시했다_내린_행도_교체하지_않는다() -> None:
    # 내려서 review가 됐어도 승인 이력이 있으면(학습 기록이 붙어 있을 수 있음) 새 버전으로
    plan = plan_scenario([ExistingScenario("u", 1, "review", True)])
    assert (plan.action, plan.version) == ("insert", 2)


def test_계획_게시본과_검수중_새버전이_함께_있으면_새버전_교체() -> None:
    plan = plan_scenario([ExistingScenario("p", 1, "published", True), ExistingScenario("n", 2, "review", False)])
    assert (plan.action, plan.scenario_id, plan.version) == ("replace", "n", 2)


def test_시나리오_행() -> None:
    row = scenario_row(APP, event_uuid="E", version=2, qa_iterations=3)
    assert row == {
        "event_id": "E", "job_mode": "operator", "title": "운전원 시나리오", "summary": "요약", "difficulty": 5,
        "version": 2, "status": "review", "qa_status": "needs_attention", "qa_iterations": 3,
        "cause_chain": ["원인 1", "원인 2"], "lessons": ["교훈"],
    }
    assert "published" not in json.dumps(row)


def test_장면_선택지_행() -> None:
    rows = scene_rows(APP, {"s1a": ["원문 구절", "둘", "셋", "넷"]}, {"investigation": "DOC-I"})
    assert [s["seq"] for s, _ in rows] == [1, 2]  # seq 순
    s1, c1 = rows[0]
    assert s1["status"] == "review" and json.loads(s1["visible_info"]) == ["a", "b"] and s1["question"] == "무엇을?"
    assert rows[1][0]["question"] == "다음 행동은?"  # 빈 질문은 DB 기본 문구
    assert [c["seq"] for c in c1] == [1, 2] and [c["is_best"] for c in c1] == [False, True]
    assert c1[0]["evidence"] == ["원문 구절", "둘", "셋"] and c1[1]["evidence"] == []
    assert json.loads(c1[0]["citations"]) == [{"document": "investigation", "page": 6, "section": "2.2", "document_id": "DOC-I"}]
    assert all(c["status"] == "review" and c["qa_status"] == "needs_attention" for _, cs in rows for c in cs)


def test_인용_문서id_없으면_생략() -> None:
    assert citation_json({"document": "grade", "page": 1}, {}) == {"document": "grade", "page": 1}


def test_검수루프_행() -> None:
    run = {"target_type": "scenario", "target_id": APP["id"], "iteration": 2, "generator_profile": "generate-primary",
           "generator_model": "g/m", "evaluator_profile": "evaluate-primary", "evaluator_model": "e/m",
           "rule_problems": ["s1: 인용 없음"], "warnings": ["경고"], "normalized": ["보정"],
           "scores": {"citation": 3}, "feedback": "인용 보강", "passed": False, "created_at": "2026-12-12T00:00:00+00:00"}
    row = qa_run_row(run, "U")
    assert row["target_id"] == "U" and row["iteration"] == 2 and row["passed"] is False
    assert json.loads(row["scores"]) == {"citation": 3}
    assert json.loads(row["rule_problems"]) == ["s1: 인용 없음"] and json.loads(row["warnings"]) == ["경고"]
    assert json.loads(row["details"]) == {"generator_profile": "generate-primary", "evaluator_profile": "evaluate-primary", "normalized": ["보정"]}
    assert row["generator_model"] == "g/m" and row["evaluator_model"] == "e/m" and row["created_at"].startswith("2026")
    assert qa_run_row({**run, "scores": None, "created_at": None}, "U")["scores"] is None


def test_출처_행() -> None:
    p = {"target_type": "scenario", "target_id": APP["id"], "model": "g/m", "profile": "generate-primary", "purpose": "generate",
         "models_used": ["e/m", "g/m"], "source_refs": [{"document": "investigation", "page": 6}],
         "prompt_version": {"system": "a", "author_scenario": "b"}, "generated_at": "2026-12-12T00:00:00+00:00",
         "qa_iterations": 3, "qa_scores": {"citation": 4}, "qa_status": "needs_attention"}
    row = provenance_row(p, "U")
    assert row["profile_name"] == "generate-primary" and row["models_used"] == ["e/m", "g/m"]
    assert json.loads(row["prompt_version"]) == {"author_scenario": "b", "system": "a"}
    assert json.loads(row["source_refs"]) == [{"document": "investigation", "page": 6}] and row["qa_iterations"] == 3


def test_사건은_빈_열만_채운다() -> None:
    meta = {"title": "AI 제목", "event_time": "12:03", "reactor_type": "PHWR", "report_no": "2025-07호", "report_basis": None}
    existing = {"event_time": "12:03", "reactor_type": None, "report_no": "", "report_basis": None, "title": "원천 제목"}
    assert event_fill(meta, existing) == {"reactor_type": "PHWR", "report_no": "2025-07호"}


def test_발생시각() -> None:
    assert occurred_at("2025-09-18", "18:20~18:41") == "2025-09-18T18:20:00+09:00"
    assert occurred_at("2025-09-18", "6:05") == "2025-09-18T06:05:00+09:00"
    assert occurred_at("2025-09-18", None) is None
    assert occurred_at("2025-09-18", "20:55:50") == "2025-09-18T20:55:50+09:00"
    assert occurred_at("2025-09-18", "20:44:05~20:56") == "2025-09-18T20:44:05+09:00"


def test_구조화_행() -> None:
    st = {"qa_status": "passed", "qa_iterations": 2,
          "timeline": [{"seq": 1, "date": "2025-09-18", "time_label": "10:00", "description": "회의", "is_decision_point": True,
                        "citations": [{"document": "investigation", "page": 5}]}],
          "causes": [{"level": "direct", "analyst": "kins", "description": "원인", "cause_tags": ["절차 준수"],
                      "citations": [{"document": "investigation", "page": 11}]}],
          "actions": [{"term": "short", "description": "조치", "due_text": "2025.12", "citations": []}],
          "lessons": [{"text": "교훈", "cause_tags": ["CAP"], "job_modes": ["operator"], "citations": []}]}
    rows = structure_rows(st)
    t = rows["timeline_items"][0]
    assert t["occurred_at"] == "2025-09-18T10:00:00+09:00" and t["source_page"] == 5 and t["is_decision_point"]
    assert t["status"] == "review" and t["qa_iterations"] == 2
    assert rows["causes"][0]["source_page"] == 11 and rows["actions"][0]["due_text"] == "2025.12"
    assert rows["lessons"][0]["job_modes"] == ["operator"]


def _write(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")


def test_출력_폴더_읽기(tmp_path: Path) -> None:
    out = tmp_path / "2025-09-19_월성2호기"
    _write(out / "run.json", {"event_id": "2025-09-19_월성2호기"})
    _write(out / "scenarios" / "operator.json", APP)
    _write(out / "scenarios" / "operator.anchors.json", [])
    _write(out / "scenarios" / "operator.evidence.json", {"s1a": ["구절"]})
    _write(out / "scenarios" / "other.invalid.json", {})
    data = read_output(out)
    assert data.event_id == "2025-09-19_월성2호기" and data.structured is None
    assert list(data.scenarios) == ["operator"] and data.evidence["operator"] == {"s1a": ["구절"]}
    assert any("other.invalid.json" in n for n in data.notes)


def test_CLI_연결정보가_없으면_안내만(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.delenv("SUPABASE_DB_URL", raising=False)
    (tmp_path / "x").mkdir()
    assert main([str(tmp_path / "x")]) == 0
    assert "SUPABASE_DB_URL" in capsys.readouterr().out
    assert main([str(tmp_path / "없음")]) == 2


class FakeConn:
    """실행한 SQL을 기록하고, events 조회와 표별 게시 행 수만 답하는 가짜 연결 (psycopg 없이 load() 흐름 확인)."""

    def __init__(self, published: dict[str, int]) -> None:
        self.published = published
        self.executed: list[tuple[str, Any]] = []
        self._one: Any = None

    def transaction(self) -> FakeConn:
        return self

    def cursor(self) -> FakeConn:
        return self

    def __enter__(self) -> FakeConn:
        return self

    def __exit__(self, *exc: object) -> None:
        return None

    def execute(self, sql: str, params: Any = None) -> None:
        self.executed.append((sql, params))
        if "from public.events" in sql:
            self._one = ("E-UUID", "published", "12:03", "PHWR", "2025-07호", "근거")
        elif sql.startswith("select count(*) from public."):
            self._one = (self.published.get(sql.split("public.")[1].split()[0], 0),)
        else:
            self._one = None

    def fetchone(self) -> Any:
        return self._one

    def fetchall(self) -> list[Any]:
        return []

    def sqls(self, prefix: str) -> list[str]:
        return [sql for sql, _ in self.executed if sql.startswith(prefix)]


def _structure_run() -> RunOutput:
    event_id = "2025-09-19_월성2호기"
    structured = {"qa_status": "needs_attention", "qa_iterations": 1,
                  "timeline": [{"seq": 1, "date": "2025-09-18", "time_label": "10:00", "description": "새 타임라인"}],
                  "causes": [{"level": "direct", "analyst": "kins", "description": "새 원인"}],
                  "actions": [{"term": "short", "description": "새 조치"}],
                  "lessons": [{"text": "새 교훈"}]}
    run = {"target_type": "event_structure", "target_id": event_id, "iteration": 1, "passed": False}
    prov = {"target_type": "event_structure", "target_id": event_id, "model": "new/model"}
    return RunOutput(event_id, structured, {}, {}, [run], [prov])


def test_구조화_게시_행이_없으면_출처와_검수기록을_교체() -> None:
    conn = FakeConn({})
    log = load(conn, _structure_run())
    assert len(conn.sqls("delete from public.qa_runs")) == 1 and len(conn.sqls("delete from public.ai_provenance")) == 1
    assert len(conn.sqls("insert into public.ai_provenance")) == 1 and len(conn.sqls("insert into public.qa_runs")) == 1
    assert any("검수 기록 1회차" in line for line in log)


@pytest.mark.parametrize("published", [{"timeline_items": 3}, {"timeline_items": 3, "causes": 2, "actions": 1}])
def test_구조화_게시_행이_하나라도_있으면_출처와_검수기록은_그대로(published: dict[str, int]) -> None:
    # 사람이 게시한 뒤 일부 표만 비어 있을 때(행 0개·게시 중간 실패) 재적재: 빈 표의 초안은 넣되 게시 내용의 출처는 지키기
    conn = FakeConn(published)
    log = load(conn, _structure_run())
    assert not [sql for sql, _ in conn.executed if "qa_runs" in sql or "ai_provenance" in sql]
    for table in ("timeline_items", "causes", "actions", "lessons"):
        touched = bool(conn.sqls(f"delete from public.{table}")) and bool(conn.sqls(f"insert into public.{table}"))
        assert touched == (table not in published)
    assert any("출처·검수 기록을 바꾸지 않음" in line and "timeline_items" in line for line in log)
    assert not any("회차" in line for line in log)


def test_구조화_표가_모두_게시됐으면_아무것도_바꾸지_않는다() -> None:
    conn = FakeConn({"timeline_items": 1, "causes": 1, "actions": 1, "lessons": 1})
    load(conn, _structure_run())
    assert not conn.sqls("delete") and not conn.sqls("insert")


def test_구조화_게시_행을_세기_전에_네_표를_게시와_같은_순서로_잠근다() -> None:
    # 세고 지우는 사이 /admin/structure 게시(review_structure)가 끼어들면 게시한 행이 지워질 수 있다 (T8.4)
    conn = FakeConn({})
    load(conn, _structure_run())
    sqls = [sql for sql, _ in conn.executed]
    locks = [i for i, sql in enumerate(sqls) if sql.endswith("for update") and sql.startswith("select 1 from public.")]
    assert [sqls[i].split("public.")[1].split()[0] for i in locks] == ["timeline_items", "causes", "actions", "lessons"]
    first_count = next(i for i, sql in enumerate(sqls) if sql.startswith("select count(*) from public."))
    assert max(locks) < first_count
