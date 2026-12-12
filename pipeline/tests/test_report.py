import json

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
