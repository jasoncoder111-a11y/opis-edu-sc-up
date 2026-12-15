"""직접 작성 콘텐츠 경로 (pipeline.authored): 규칙 통과·실패, load 가능한 출력, 출처 기록."""
from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest

from pipeline import authored
from pipeline.config import EventRef
from pipeline.load import provenance_row, qa_run_row, read_output, scenario_row
from pipeline.schemas import ParsedEvent

EVENT_ID = "2025-09-19_월성2호기"
SRC = authored.AUTHORED_DIR / EVENT_ID


def _copy_src(tmp_path: Path) -> Path:
    root = tmp_path / "authored"
    shutil.copytree(SRC, root / EVENT_ID)
    return root


def _edit(path: Path, fn) -> None:  # type: ignore[no-untyped-def]
    data = json.loads(path.read_text(encoding="utf-8"))
    fn(data)
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")


def test_committed_content_passes_rules_without_warnings(ref: EventRef, parsed: ParsedEvent) -> None:
    """저장소에 올린 작성 콘텐츠는 규칙 문제·경고가 0이어야 한다 (내용을 고치면 이 테스트가 다시 확인한다)."""
    items = authored.check_items(ref, SRC, parsed)
    assert [it.job_mode for it in items] == [None, "operator", "maintenance", "other"]
    for it in items:
        assert it.problems == [], (it.target_id, it.problems)
        assert it.warnings == [], (it.target_id, it.warnings)


def test_writes_load_ready_output(tmp_path: Path) -> None:
    assert authored.main([EVENT_ID, "--out", str(tmp_path), "--strict"]) == 0
    data = read_output(tmp_path / EVENT_ID)
    assert set(data.scenarios) == {"operator", "maintenance", "other"}
    assert data.structured and data.structured["qa_status"] == "passed" and data.structured["status"] == "draft"
    for mode, app in data.scenarios.items():
        assert app["status"] == "draft" and app["qaStatus"] == "passed" and app["isSample"] is False
        assert scenario_row(app, event_uuid="e", version=1, qa_iterations=1)["status"] == "review"  # 게시 아님
        assert data.evidence[mode]  # 선택지 원문 발췌가 검수 화면용으로 남는다
        assert all("asOfSeq" not in s for s in app["scenes"])  # 시점 앵커는 앱 JSON에서 빠진다
    assert len(data.qa_runs) == len(data.provenance) == 4
    for run in data.qa_runs:
        assert run["generator_model"] == authored.DEFAULT_MODEL and run["generator_profile"] == "authored"
        assert run["rule_problems"] == [] and run["scores"] is None and run["evaluator_model"] is None
        assert "직접 작성" in run["feedback"] and "평가 모델 없음" in run["feedback"]
        # 검수 화면 배지 "Claude 작성 · 규칙 통과"는 DB qa_runs.details.generator_profile + evaluator_model 없음으로 가린다
        row = qa_run_row(run, "t")
        assert json.loads(row["details"])["generator_profile"] == "authored" and row["evaluator_model"] is None
    for p in data.provenance:
        assert p["model"] == authored.DEFAULT_MODEL and p["models_used"] == [authored.DEFAULT_MODEL]
        assert p["source_refs"] and set(p["prompt_version"]) == {"authored"}
        assert provenance_row(p, "t")["profile_name"] == "authored"  # 학습자 ⓘ 패널 표시


def test_rule_problem_blocks_output(tmp_path: Path) -> None:
    src = _copy_src(tmp_path)

    def add_number(d: dict) -> None:  # type: ignore[type-arg]
        d["scenes"][0]["narrative"] += " 약 999 kg이 새었어요."

    _edit(src / EVENT_ID / "scenarios" / "operator.json", add_number)
    out = tmp_path / "out"
    assert authored.main([EVENT_ID, "--src", str(src), "--out", str(out)]) == 1
    assert not (out / EVENT_ID).exists()


def test_future_leak_is_a_rule_problem(ref: EventRef, parsed: ParsedEvent, tmp_path: Path) -> None:
    src = _copy_src(tmp_path)

    def leak(d: dict) -> None:  # type: ignore[type-arg]
        d["scenes"][1]["choices"][0]["missedCues"] += " 04:32 펌프 정지 뒤 수위 감소가 멈췄어요."

    _edit(src / EVENT_ID / "scenarios" / "operator.json", leak)
    items = authored.check_items(ref, src / EVENT_ID, parsed, ("operator",))
    assert any("04:32" in p and "미래 정보" in p for p in items[1].problems)


def test_metadata_must_match_index_csv(ref: EventRef, parsed: ParsedEvent, tmp_path: Path) -> None:
    src = _copy_src(tmp_path)
    _edit(src / EVENT_ID / "structured.json", lambda d: d["metadata"].update(ines_grade=2))
    items = authored.check_items(ref, src / EVENT_ID, parsed, ())
    assert any("metadata.ines_grade" in p for p in items[0].problems)


def test_evidence_mismatch_is_warning_and_fails_strict(tmp_path: Path) -> None:
    src = _copy_src(tmp_path)

    def bad_evidence(d: dict) -> None:  # type: ignore[type-arg]
        d["scenes"][0]["choices"][0]["evidence"] = ["보고서에 없는 문장을 지어냈어요"]

    _edit(src / EVENT_ID / "scenarios" / "maintenance.json", bad_evidence)
    out = tmp_path / "out"
    assert authored.main([EVENT_ID, "--src", str(src), "--out", str(out), "--strict"]) == 1
    assert authored.main([EVENT_ID, "--src", str(src), "--out", str(out)]) == 0  # 경고만이면 적재용 출력은 쓴다
    runs = json.loads((out / EVENT_ID / "qa_runs.json").read_text(encoding="utf-8"))
    assert any("evidence" in w for r in runs for w in r["warnings"])


def test_second_opinion_records_evaluator(tmp_path: Path) -> None:
    assert authored.main([EVENT_ID, "--out", str(tmp_path), "--second-opinion", "fake"]) == 0
    data = read_output(tmp_path / EVENT_ID)
    for run in data.qa_runs:
        assert run["evaluator_model"] == "fake/evaluator-v1" and run["scores"]
    assert all("fake/evaluator-v1" in p["models_used"] for p in data.provenance)


def test_author_json_overrides_model(tmp_path: Path) -> None:
    src = _copy_src(tmp_path)
    (src / EVENT_ID / "author.json").write_text(json.dumps({"model": "someone/else"}), encoding="utf-8")
    assert authored.main([EVENT_ID, "--src", str(src), "--out", str(tmp_path / "out")]) == 0
    prov = json.loads((tmp_path / "out" / EVENT_ID / "provenance.json").read_text(encoding="utf-8"))
    assert {p["model"] for p in prov} == {"someone/else"}


@pytest.mark.parametrize("argv", [["없는사건"], ["2021-03-22_한울1호기"]])
def test_missing_event_or_source(argv: list[str], tmp_path: Path) -> None:
    # 작성 콘텐츠가 없는 상위 폴더(--src)를 줘서, 실제 content/authored에 사건이 추가돼도 깨지지 않게 한다
    empty = tmp_path / "empty"
    empty.mkdir()
    assert authored.main([*argv, "--src", str(empty), "--out", str(tmp_path / "out")]) == 2
