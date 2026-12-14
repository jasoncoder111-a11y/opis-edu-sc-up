"""끝까지: 가짜 모델로 월성2 사건을 parse → structure → author → 검수루프 → provenance까지."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from pipeline.__main__ import main
from pipeline.ai.profiles import fake_router
from pipeline.run import run_event
from pipeline.schemas import AppScenario, ParsedEvent, Provenance, QaRun, StructuredEvent

from .conftest import EVENT_ID, FIXED_NOW


def test_가짜_모델로_끝까지(tmp_path: Path, parsed: ParsedEvent) -> None:
    router = fake_router()
    summary = run_event(EVENT_ID, router, tmp_path, now=lambda: FIXED_NOW)
    out = tmp_path / EVENT_ID
    assert summary.errors == []
    assert summary.structure_status == "passed"
    assert summary.scenarios == {"operator": "passed", "maintenance": "passed", "other": "passed"}
    # 구조화 2 + 평가 1 + 직무별(뼈대 1 + 장면 4 + 평가 1) × 3 = 21
    assert summary.calls == 21

    st = StructuredEvent.model_validate_json((out / "structured.json").read_text(encoding="utf-8"))
    assert st.status == "draft" and st.qa_status == "passed" and st.qa_iterations == 1

    page_counts = {d.kind: d.page_count for d in parsed.documents}
    for mode in ("operator", "maintenance", "other"):
        sc = AppScenario.model_validate_json((out / "scenarios" / f"{mode}.json").read_text(encoding="utf-8"))
        assert sc.status == "draft" and sc.job_mode == mode and sc.event_id == EVENT_ID and not sc.is_sample
        assert sc.scenes and all(sum(c.is_best for c in s.choices) == 1 for s in sc.scenes)
        for s in sc.scenes:
            for c in s.choices:
                assert c.citations and all(x.page and 1 <= x.page <= page_counts[x.document] for x in c.citations)
        anchors = json.loads((out / "scenarios" / f"{mode}.anchors.json").read_text(encoding="utf-8"))
        assert [a["scene_id"] for a in anchors] == [s.id for s in sc.scenes]
        evidence = json.loads((out / "scenarios" / f"{mode}.evidence.json").read_text(encoding="utf-8"))
        assert evidence and set(evidence) <= {c.id for s in sc.scenes for c in s.choices}

    prov = [Provenance.model_validate(p) for p in json.loads((out / "provenance.json").read_text(encoding="utf-8"))]
    assert [p.target_type for p in prov] == ["event_structure", "scenario", "scenario", "scenario"]
    for p in prov:
        assert p.status == "draft" and p.review_status is None
        assert p.model == "fake/generator-v1" and "fake/evaluator-v1" in p.models_used
        assert p.source_refs and p.qa_iterations == 1 and p.qa_scores and p.generated_at == FIXED_NOW
        assert "system" in p.prompt_version and "evaluate" in p.prompt_version

    runs = [QaRun.model_validate(r) for r in json.loads((out / "qa_runs.json").read_text(encoding="utf-8"))]
    assert len(runs) == 4 and all(r.passed for r in runs)
    assert all(r.generator_model != r.evaluator_model for r in runs)
    assert (out / "parsed.json").exists() and (out / "run.json").exists()


def test_CLI_fake(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["run", "--event", EVENT_ID, "--model", "fake", "--out", str(tmp_path), "--modes", "operator"]) == 0
    assert "시나리오: {'operator': 'passed'}" in capsys.readouterr().out
    assert (tmp_path / EVENT_ID / "scenarios" / "operator.json").exists()


def test_CLI_시간_제한으로_중단돼도_요약을_남긴다(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """run 49192574767: 작업이 통째로 취소돼 run.json·qa_runs.json이 없었다 (호출 기록·점수를 볼 수 없었다)."""
    from pipeline import run as run_mod

    def interrupted(*_a: object, **_kw: object) -> None:
        raise KeyboardInterrupt  # 워크플로의 timeout이 보낸 SIGTERM

    monkeypatch.setattr(run_mod, "generate_scenario", interrupted)
    assert main(["run", "--event", EVENT_ID, "--model", "fake", "--out", str(tmp_path)]) == 5
    run = json.loads((tmp_path / EVENT_ID / "run.json").read_text(encoding="utf-8"))
    assert run["structure_status"] == "passed" and run["scenarios"] == {} and len(run["call_log"]) == 3
    assert len(json.loads((tmp_path / EVENT_ID / "qa_runs.json").read_text(encoding="utf-8"))) == 1


def test_CLI_키가_없으면_호출_없이_종료(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    assert main(["run", "--event", EVENT_ID, "--model", "openrouter", "--out", str(tmp_path)]) == 2
    assert not (tmp_path / EVENT_ID).exists()


def test_CLI_없는_사건(tmp_path: Path) -> None:
    assert main(["run", "--event", "1999-01-01_없음", "--out", str(tmp_path)]) == 2


def test_작성_입력에_원문과_장면_시점_제한(tmp_path: Path, parsed: ParsedEvent) -> None:
    router = fake_router()
    run_event(EVENT_ID, router, tmp_path, now=lambda: FIXED_NOW, job_modes=("operator",))
    gen = router.profiles[0].generator
    outline = next(r for r in gen.requests if r.task == "author_outline")  # type: ignore[attr-defined]
    assert outline.payload["scene_limits"] and outline.payload["decision_points"]
    author = next(r for r in gen.requests if r.task == "author_scene")  # type: ignore[attr-defined]
    srcs = author.payload["sources"]
    assert srcs and all("text" in s for s in srcs)
    assert ("investigation", 24) in {(s["document"], s["page"]) for s in srcs}  # 재발방지대책 쪽(조치 인용)
    # 장면 요청에는 그 장면 시점의 제한만 넣는다
    assert list(author.payload["scene_limits"]) == [str(author.payload["scene"]["asOfSeq"])]
    assert "output_schema" in author.payload
    ev = next(r for r in router.profiles[1].generator.requests if r.payload.get("kind") == "scenario")  # type: ignore[attr-defined]
    assert "timeline_brief" in ev.payload and "scene_limits" in ev.payload and "auto_check_warnings" in ev.payload
