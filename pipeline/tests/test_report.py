import json
from pathlib import Path

from pipeline.report import summarize


def test_summarize_reads_runs(tmp_path):
    (tmp_path / "run.json").write_text(json.dumps({
        "event_id": "e1", "structure_status": "passed", "scenarios": {"operator": "needs_attention"},
        "errors": ["x"], "call_log": [{"purpose": "generate", "profile": "p", "model": "m", "error": "boom"}],
    }), encoding="utf-8")
    (tmp_path / "qa_runs.json").write_text(json.dumps([
        {"target_type": "scenario", "target_id": "s", "iteration": 1, "generator_model": "g",
         "evaluator_model": "v", "scores": {"a": 3}, "rule_problems": ["r1"], "feedback": "f" * 500, "passed": False},
    ]), encoding="utf-8")
    lines = summarize(tmp_path, feedback_chars=10)
    text = "\n".join(lines)
    assert "e1" in text and "오류: x" in text and "boom" in text
    assert "미통과" in text and "규칙: r1" in text
    assert "f" * 11 not in text


def test_summarize_empty_dir(tmp_path):
    assert summarize(tmp_path)[0].startswith("사건: None")


def test_잘린_응답과_종료_사유를_요약에_보인다(tmp_path: Path) -> None:
    (tmp_path / "run.json").write_text(json.dumps({
        "event_id": "e", "calls": 2, "cached_calls": 0,
        "call_log": [
            {"purpose": "generate", "task": "author_scenario", "model": "m/gen", "ok": True, "finish_reason": "length"},
            {"purpose": "evaluate", "task": "evaluate", "model": "m/eval", "ok": True, "finish_reason": "stop"},
        ],
    }, ensure_ascii=False), encoding="utf-8")
    lines = summarize(tmp_path)
    assert any("응답 잘림: author_scenario m/gen finish_reason=length" in x for x in lines)
    assert any("응답 종료 사유: length, stop" in x for x in lines)
    assert not any("AI 응답 시간" in x for x in lines)  # 시간 기록이 없는 예전 실행


def test_AI_응답_시간을_요약에_보인다(tmp_path: Path) -> None:
    """run 49192574767이 60분 제한에 걸렸는데 어디서 시간이 갔는지 기록이 없었다."""
    (tmp_path / "run.json").write_text(json.dumps({
        "event_id": "e", "calls": 3, "cached_calls": 1,
        "call_log": [
            {"purpose": "generate", "task": "author_scene", "model": "m/gen", "ok": True, "seconds": 90.0},
            {"purpose": "generate", "task": "author_scene", "model": "m/gen", "ok": True, "seconds": 150.0},
            {"purpose": "evaluate", "task": "evaluate", "model": "m/eval", "ok": False, "code": "unavailable", "seconds": 60.0},
            {"purpose": "generate", "task": "author_outline", "model": "m/gen", "ok": True, "cached": True, "seconds": 0.0},
        ],
    }, ensure_ascii=False), encoding="utf-8")
    line = next(x for x in summarize(tmp_path) if x.startswith("AI 응답 시간"))
    assert "합계 5.0분" in line and "author_scene 4.0분, evaluate 1.0분" in line
    assert "가장 느린 호출 author_scene m/gen 150초" in line
