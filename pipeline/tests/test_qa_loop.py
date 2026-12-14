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
    gen = ScriptedGenerator("m/gen", [_leaky(scenario_draft, n) for n in range(1, 7)])
    ev = ScriptedGenerator("m/eval", [])
    out = run_qa_loop("scenario", "x", leaky, GEN, _deps(gen, ev, parsed, structured), max_rounds=3)
    assert out.qa_status == "needs_attention" and out.iterations == 3
    assert [r.iteration for r in out.runs] == [1, 2, 3]
    # 개선은 2회차·3회차 앞에서만 (3회차 뒤에는 하지 않는다). 문제가 그대로면 같은 회차에서 다시 묻고,
    # 오류 내용이 같으면 프롬프트도 같아 세 번째는 응답 캐시가 받으므로 실제 호출은 회차당 2번이다
    assert len(gen.requests) == 2 * 2


def test_점수가_빠지면_미달() -> None:
    rubric = load_rubric("scenario")
    assert failed_criteria({"citation": 5}, rubric)
    assert failed_criteria({k: v["min"] for k, v in rubric.items()}, rubric) == []


def test_개선_응답에_빠진_키는_이전_값_유지(scenario_draft: dict[str, Any], parsed: ParsedEvent, structured: dict[str, Any]) -> None:
    partial = {k: v for k, v in _leaky(scenario_draft).items() if k != "lessons"}
    partial["scenes"] = scenario_draft["scenes"]  # 누출만 고치고 lessons는 빼고 돌려준 응답
    gen = ScriptedGenerator("m/gen", [partial])
    ev = ScriptedGenerator("m/eval", [_good_scores()])
    out = run_qa_loop("scenario", "x", _leaky(scenario_draft), GEN, _deps(gen, ev, parsed, structured))
    assert out.qa_status == "passed" and out.draft["lessons"] == scenario_draft["lessons"]
    assert any("'lessons'는 이전 초안 값 유지" in n for n in out.runs[1].normalized)


def test_정규화로_고칠_수_있으면_개선_호출_없이_평가(scenario_draft: dict[str, Any], parsed: ParsedEvent, structured: dict[str, Any]) -> None:
    from pipeline.grounding import PageIndex
    from pipeline.normalize import normalize_scenario

    draft = copy.deepcopy(scenario_draft)
    draft["lessons"] = [f"교훈 {i}" for i in range(6)]
    draft["extra"] = 1
    gen = ScriptedGenerator("m/gen", [])
    ev = ScriptedGenerator("m/eval", [_good_scores()])
    deps = _deps(gen, ev, parsed, structured)
    idx = PageIndex(parsed)
    deps.normalize = lambda d: normalize_scenario(d, idx)
    out = run_qa_loop("scenario", "x", draft, GEN, deps)
    assert out.qa_status == "passed" and out.iterations == 1 and not gen.requests
    assert len(out.draft["lessons"]) == 3 and "extra" not in out.draft
    assert out.runs[0].normalized


def test_개선이_더_나빠지면_가장_나았던_초안을_남긴다(scenario_draft: dict[str, Any], parsed: ParsedEvent, structured: dict[str, Any]) -> None:
    low = _good_scores()
    low["scores"]["citation"] = 4
    low["issues"] = ["s1a: 인용 쪽에 없는 내용"]
    broken = {**scenario_draft, "scenes": [{"id": "s1"}]}  # 스키마가 깨진 개선 결과
    gen = ScriptedGenerator("m/gen", [broken, *({**broken, "title": f"y{i}"} for i in range(3))])
    ev = ScriptedGenerator("m/eval", [low])
    out = run_qa_loop("scenario", "x", scenario_draft, GEN, _deps(gen, ev, parsed, structured), max_rounds=3)
    assert out.qa_status == "needs_attention" and out.iterations == 3
    assert out.best_iteration == 1 and out.draft == scenario_draft and out.scores == low["scores"]


def test_개선_입력에_경고_평가_추가정보가_모두_들어간다(scenario_draft: dict[str, Any], parsed: ParsedEvent, structured: dict[str, Any]) -> None:
    low = _good_scores()
    low["scores"]["choice_quality"] = 2
    low["issues"] = ["s3·s4 정답이 같음"]
    gen = ScriptedGenerator("m/gen", [_revised(scenario_draft)])
    ev = ScriptedGenerator("m/eval", [low, _good_scores()])
    deps = _deps(gen, ev, parsed, structured)
    deps.warnings = lambda d: ["s2: 경고 예시"]
    deps.extra_for = lambda d: {"scene_limits": {"7": {"forbidden": ["04:00"]}}}
    out = run_qa_loop("scenario", "x", scenario_draft, GEN, deps)
    assert out.qa_status == "passed"
    refine_prompt = gen.requests[0].prompt
    for needle in ('"warnings"', "s2: 경고 예시", "s3·s4 정답이 같음", '"scene_limits"', "choice_quality"):
        assert needle in refine_prompt
    eval_prompt = ev.requests[0].prompt
    assert '"auto_check_warnings"' in eval_prompt and "s2: 경고 예시" in eval_prompt and '"scene_limits"' in eval_prompt
    assert out.runs[0].warnings == ["s2: 경고 예시"]


def test_고친_장면만_돌려주면_나머지_장면은_유지(scenario_draft: dict[str, Any], parsed: ParsedEvent, structured: dict[str, Any]) -> None:
    from pipeline.qa.loop import carry_over

    only_s1 = {**scenario_draft, "scenes": [copy.deepcopy(scenario_draft["scenes"][0])]}
    only_s1["scenes"][0]["question"] = "고친 질문"
    merged, notes = carry_over(only_s1, scenario_draft)
    assert [s["id"] for s in merged["scenes"]] == [s["id"] for s in scenario_draft["scenes"]]
    assert merged["scenes"][0]["question"] == "고친 질문" and merged["scenes"][1] == scenario_draft["scenes"][1]
    assert notes and "이전 초안 값 유지" in notes[0]
    renamed = {**scenario_draft, "scenes": [{**scenario_draft["scenes"][0], "id": "n1"}]}  # 새로 짠 장면은 건드리지 않는다
    assert carry_over(renamed, scenario_draft)[0]["scenes"] == renamed["scenes"]
    added = {**scenario_draft, "scenes": [only_s1["scenes"][0], {**scenario_draft["scenes"][1], "id": "s9", "asOfSeq": 999}]}
    ids = [s["id"] for s in carry_over(added, scenario_draft)[0]["scenes"]]  # 고친 장면 + 새 장면 → 합치고 시점순
    assert ids == [s["id"] for s in scenario_draft["scenes"]] + ["s9"]


def test_장면_하나를_최상위_객체로_돌려줘도_패치로_받는다(scenario_draft: dict[str, Any]) -> None:
    """run 49185056814: 개선 응답이 장면 객체 하나였고, 정규화가 스키마 밖 키로 보고 전부 지워 고친 내용이 사라졌다."""
    from pipeline.qa.loop import carry_over

    bare = {**copy.deepcopy(scenario_draft["scenes"][1]), "question": "고친 질문"}
    merged, notes = carry_over(bare, scenario_draft)
    assert [s["id"] for s in merged["scenes"]] == [s["id"] for s in scenario_draft["scenes"]]
    assert merged["scenes"][1]["question"] == "고친 질문" and merged["scenes"][0] == scenario_draft["scenes"][0]
    assert merged["title"] == scenario_draft["title"] and "narrative" not in merged and notes
    # 새 장면 하나만 와도 기존 장면을 버리지 않는다
    extra = {**copy.deepcopy(scenario_draft["scenes"][0]), "id": "s9", "asOfSeq": 999}
    assert [s["id"] for s in carry_over(extra, scenario_draft)[0]["scenes"]] == [s["id"] for s in scenario_draft["scenes"]] + ["s9"]
    # 장면 필드와 scenes가 함께 온 응답 (run 49199954589): 최상위 장면도 살린다
    both = {**copy.deepcopy(scenario_draft["scenes"][1]), "question": "고친 질문 2",
            "scenes": [{**copy.deepcopy(scenario_draft["scenes"][0]), "question": "고친 질문 1"}]}
    merged, _ = carry_over(both, scenario_draft)
    assert [s["question"] for s in merged["scenes"][:2]] == ["고친 질문 1", "고친 질문 2"]
    assert "narrative" not in merged and len(merged["scenes"]) == len(scenario_draft["scenes"])
    # 구조화 초안(장면 없음)은 건드리지 않는다
    assert carry_over({"narrative": "n", "choices": []}, {"timeline": []})[0] == {"narrative": "n", "choices": [], "timeline": []}


def test_장면_seq는_정규화로_다시_매긴다(scenario_draft: dict[str, Any], parsed: ParsedEvent, structured: dict[str, Any]) -> None:
    from pipeline.grounding import PageIndex
    from pipeline.normalize import normalize_scenario

    scenario_draft["scenes"][-1]["seq"] = 9
    fixed, notes = normalize_scenario(scenario_draft, PageIndex(parsed))
    assert [s["seq"] for s in fixed["scenes"]] == list(range(1, len(fixed["scenes"]) + 1))
    assert check_scenario(fixed, parsed, structured["timeline"]) == [] and any("seq" in n for n in notes)


def test_지적된_장면을_개선_입력에_알리고_패치에_빠지면_기록한다(scenario_draft: dict[str, Any], parsed: ParsedEvent,
                                                           structured: dict[str, Any]) -> None:
    """운영 실행에서 refine이 문제 장면을 빠뜨려 같은 규칙 위반이 회차마다 되살아났다."""
    bad = _leaky(scenario_draft)
    patch = copy.deepcopy(bad)
    patch["scenes"] = [s for s in patch["scenes"] if s["id"] != "s1"]  # 문제 장면(s1)을 빠뜨린 패치
    gen = ScriptedGenerator("m/gen", [patch, patch, patch])  # 2번 다시 물어도 그대로면 마지막을 받아들인다
    ev = ScriptedGenerator("m/eval", [_good_scores()])
    out = run_qa_loop("scenario", "x", bad, GEN, _deps(gen, ev, parsed, structured))
    assert '"must_fix_scenes"' in gen.requests[0].prompt and '"s1"' in gen.requests[0].prompt
    assert any("지적된 장면 s1" in n for n in out.runs[1].normalized)
    assert out.qa_status == "needs_attention" and len(ev.requests) == 0  # 평가까지 못 간다
