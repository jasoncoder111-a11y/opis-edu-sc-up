"""T2.11 검수루프: 규칙 실패 → 개선, 평가 미달 → 개선, 최대 3회 → needs_attention, 평가자는 다른 모델."""
from __future__ import annotations

import copy
from typing import Any

from pipeline.ai.fake import ScriptedGenerator
from pipeline.ai.router import Profile, Routed, Router
from pipeline.qa.loop import QaDeps, failed_criteria, load_rubric, run_qa_loop
from pipeline.qa.rules import check_scenario
from pipeline.schemas import ParsedEvent

from .conftest import FIXED_NOW

GEN = Routed(text="", model="m/gen", profile="gen")


def _good_scores(kind: str = "scenario") -> dict[str, Any]:
    return {"scores": {k: v["min"] for k, v in load_rubric(kind).items()}, "feedback": "좋아요", "issues": []}


def _deps(gen: ScriptedGenerator, ev: ScriptedGenerator, parsed: ParsedEvent, structured: dict[str, Any]) -> QaDeps:
    router = Router(profiles=[
        Profile("gen", ("generate",), "m/gen", 1, gen),
        Profile("ev-same", ("evaluate",), "m/gen", 1, ScriptedGenerator("m/gen", [])),  # 생성 모델과 같음 → 제외돼야 함
        Profile("ev", ("evaluate",), "m/eval", 2, ev),
    ], sleep=lambda _s: None)
    return QaDeps(router, "scenario", lambda d: check_scenario(d, parsed, structured["timeline"]),
                  lambda d: [], context={"job_mode": "maintenance"}, now=lambda: FIXED_NOW)


def _leaky(draft: dict[str, Any], n: int = 0) -> dict[str, Any]:
    bad = copy.deepcopy(draft)
    bad["scenes"][0]["visibleInfo"].append("필터 격실에서 약 265.4 kg 누설수 회수")
    bad["title"] += " " * n  # 회차마다 다른 초안 (같은 요청은 응답 캐시가 재사용한다)
    return bad


def _revised(draft: dict[str, Any]) -> dict[str, Any]:
    new = copy.deepcopy(draft)
    new["summary"] += " 다시 다듬었어요."
    return new


def test_첫_회차에_통과(scenario_draft: dict[str, Any], parsed: ParsedEvent, structured: dict[str, Any]) -> None:
    ev = ScriptedGenerator("m/eval", [_good_scores()])
    out = run_qa_loop("scenario", "x", scenario_draft, GEN, _deps(ScriptedGenerator("m/gen", []), ev, parsed, structured))
    assert out.qa_status == "passed" and out.iterations == 1
    run = out.runs[0]
    assert run.passed and run.evaluator_profile == "ev" and run.evaluator_model == "m/eval"
    assert run.generator_model != run.evaluator_model


def test_미래_정보_누출은_평가_없이_개선된다(scenario_draft: dict[str, Any], parsed: ParsedEvent, structured: dict[str, Any]) -> None:
    gen = ScriptedGenerator("m/gen", [scenario_draft])  # refine이 누출을 고친 초안을 돌려준다
    ev = ScriptedGenerator("m/eval", [_good_scores()])
    out = run_qa_loop("scenario", "x", _leaky(scenario_draft), GEN, _deps(gen, ev, parsed, structured))
    assert out.qa_status == "passed" and out.iterations == 2
    first = out.runs[0]
    assert not first.passed and first.scores is None and first.evaluator_model is None  # LLM 평가 생략
    assert any("미래 정보" in p for p in first.rule_problems)
    assert len(ev.requests) == 1  # 평가는 고친 뒤 한 번만
    assert '"rule_problems"' in gen.requests[0].prompt and "미래 정보" in gen.requests[0].prompt


def test_평가_미달이면_피드백으로_개선(scenario_draft: dict[str, Any], parsed: ParsedEvent, structured: dict[str, Any]) -> None:
    low = _good_scores()
    low["scores"]["hindsight"] = 2
    low["feedback"] = "s1 장면에 결과가 암시됨"
    gen = ScriptedGenerator("m/gen", [_revised(scenario_draft)])
    ev = ScriptedGenerator("m/eval", [low, _good_scores()])
    out = run_qa_loop("scenario", "x", scenario_draft, GEN, _deps(gen, ev, parsed, structured))
    assert out.qa_status == "passed" and out.iterations == 2
    assert out.runs[0].scores == low["scores"] and not out.runs[0].passed
    assert "hindsight" in (out.runs[0].feedback or "")
    assert "s1 장면에 결과가 암시됨" in gen.requests[0].prompt


def test_3회_후에도_미달이면_needs_attention(scenario_draft: dict[str, Any], parsed: ParsedEvent, structured: dict[str, Any]) -> None:
    leaky = _leaky(scenario_draft)
    gen = ScriptedGenerator("m/gen", [_leaky(scenario_draft, 1), _leaky(scenario_draft, 2), _leaky(scenario_draft, 3)])
    ev = ScriptedGenerator("m/eval", [])
    out = run_qa_loop("scenario", "x", leaky, GEN, _deps(gen, ev, parsed, structured), max_rounds=3)
    assert out.qa_status == "needs_attention" and out.iterations == 3
    assert [r.iteration for r in out.runs] == [1, 2, 3]
    assert len(gen.requests) == 2  # 개선은 최대 2번 (3회차 뒤에는 하지 않는다)


def test_점수가_빠지면_미달() -> None:
    rubric = load_rubric("scenario")
    assert failed_criteria({"citation": 5}, rubric)
    assert failed_criteria({k: v["min"] for k, v in rubric.items()}, rubric) == []
