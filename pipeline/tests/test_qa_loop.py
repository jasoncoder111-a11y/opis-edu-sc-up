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


def test_자동으로_덧붙인_인용은_평가자에게_알린다(scenario_draft: dict[str, Any], parsed: ParsedEvent, structured: dict[str, Any]) -> None:
    """run 49199954589: 수치 때문에 덧붙인 쪽(12:28이 적힌 7쪽)을 평가자가 '발췌가 없다'고 감점했다."""
    note = "s1a: '12:28'이(가) 적힌 investigation 7쪽 인용 추가"
    ev = ScriptedGenerator("m/eval", [_good_scores()])
    deps = _deps(ScriptedGenerator("m/gen", []), ev, parsed, structured)
    deps.normalize = lambda d: (d, [note, "s1: 스키마 밖 키 삭제"])
    out = run_qa_loop("scenario", "x", scenario_draft, GEN, deps)
    assert out.qa_status == "passed" and ev.requests[0].payload["auto_added_citations"] == [note]


def _scene_deps(gen: ScriptedGenerator, ev: ScriptedGenerator, parsed: ParsedEvent, structured: dict[str, Any]) -> QaDeps:
    deps = _deps(gen, ev, parsed, structured)
    deps.refine_by_scene = True
    return deps


def test_지적을_장면별_최상위_그밖으로_나눈다() -> None:
    from pipeline.qa.loop import split_feedback

    ids = ["s1", "s2", "s10"]
    rules = ["s1 choice s1c label: 미래 정보", "s2/s2a: 인용에 쪽 번호가 없습니다", "s10: seq 순서가 맞지 않습니다",
             "scenario 스키마: scenes.1.choices.0.evidence List should have at most 3 items",
             "summary·lessons: 비난 표현", "장면은 3~5개여야 합니다 (2개)"]
    by, top, other = split_feedback(rules, ids)
    assert by["s1"] == rules[:1] and by["s2"] == [rules[1], rules[3]] and by["s10"] == [rules[2]]
    assert top == [rules[4]] and other == [rules[5]]
    # 경고 "s2: 최선 선택지가 s1와 같습니다"는 s2 것이다 (줄 머리만 본다). 평가자 지적은 줄 어디든 본다
    assert split_feedback(["s2: 최선 선택지가 s1와 같습니다"], ids)[0] == {"s1": [], "s2": ["s2: 최선 선택지가 s1와 같습니다"], "s10": []}
    by, top, other = split_feedback(["s1b·s2c choice_quality: 오답이 겹침", "causeChain[0]: 원문에 없음", "style 전체: 문체 혼재"],
                                    ids, anywhere=True)
    assert by["s1"] and by["s2"] and not by["s10"] and top == ["causeChain[0]: 원문에 없음"] and other == ["style 전체: 문체 혼재"]


def test_평가_미달이면_지적받은_장면만_따로_개선한다(scenario_draft: dict[str, Any], parsed: ParsedEvent,
                                                structured: dict[str, Any]) -> None:
    """run 49199954589: 시나리오 전체를 한 번에 고치게 하니 지적 12~13건 중 일부만 반영되고 장면이 응답에서 빠졌다."""
    low = _good_scores()
    low["scores"]["citation"] = 2
    low["feedback"] = "인용이 맞지 않는 선택지가 있어요"
    low["issues"] = ["s2a citations: 6쪽에 해당 내용 없음 → 6쪽 인용 삭제", "causeChain[0]: 원문에 없는 표현 → 삭제",
                     "style 전체: 문체 혼재 → 존댓말로 통일"]
    fixed_scene = {**copy.deepcopy(scenario_draft["scenes"][1]), "question": "고친 질문"}
    gen = ScriptedGenerator("m/gen", [{"scene": fixed_scene}, {"causeChain": ["고친 원인"]}])
    ev = ScriptedGenerator("m/eval", [low, _good_scores()])
    out = run_qa_loop("scenario", "x", scenario_draft, GEN, _scene_deps(gen, ev, parsed, structured))
    assert out.qa_status == "passed" and out.iterations == 2
    assert [r.task for r in gen.requests] == ["refine_scene", "refine_summary"]  # s2만, 그리고 최상위 필드
    p = gen.requests[0].payload
    assert p["scene"]["id"] == "s2" and p["issues"] == low["issues"][:1] and low["issues"][2] in p["general_issues"]
    assert all(o["id"] != "s2" and "best" in o for o in p["other_scenes"]) and p["feedback"] == low["feedback"]
    assert gen.requests[1].payload["problems"] == low["issues"][1:2]
    assert out.draft["scenes"][1]["question"] == "고친 질문" and out.draft["causeChain"] == ["고친 원인"]
    assert out.draft["scenes"][0] == scenario_draft["scenes"][0] and out.draft["title"] == scenario_draft["title"]
    assert len(out.routed) == 3 and "refine_scene" in out.prompt_versions


def test_장면_개선은_규칙_문제가_남으면_그_장면만_다시_묻는다(scenario_draft: dict[str, Any], parsed: ParsedEvent,
                                                      structured: dict[str, Any]) -> None:
    leaky = _leaky(scenario_draft)
    clean = scenario_draft["scenes"][0]
    gen = ScriptedGenerator("m/gen", [{"scene": leaky["scenes"][0]}, clean])  # 두 번째는 장면 객체 그대로 온 응답
    ev = ScriptedGenerator("m/eval", [_good_scores()])
    out = run_qa_loop("scenario", "x", leaky, GEN, _scene_deps(gen, ev, parsed, structured))
    assert out.qa_status == "passed" and out.iterations == 2
    assert [r.task for r in gen.requests] == ["refine_scene", "refine_scene"]
    assert gen.requests[0].payload["scene"]["id"] == "s1" and any("미래 정보" in p for p in gen.requests[0].payload["rule_problems"])
    assert "그대로 남아 있습니다" in gen.requests[1].prompt


def test_장면에_속하지_않는_규칙_문제는_전체_개선으로_고친다(scenario_draft: dict[str, Any], parsed: ParsedEvent,
                                                     structured: dict[str, Any]) -> None:
    short = {**scenario_draft, "scenes": scenario_draft["scenes"][:2]}  # 장면 수 부족은 장면 하나로 못 고친다
    gen = ScriptedGenerator("m/gen", [scenario_draft])
    ev = ScriptedGenerator("m/eval", [_good_scores()])
    out = run_qa_loop("scenario", "x", short, GEN, _scene_deps(gen, ev, parsed, structured))
    assert out.qa_status == "passed" and [r.task for r in gen.requests] == ["refine_scenario"]


def test_한_장면_개선이_실패해도_남은_장면은_고친다(scenario_draft: dict[str, Any], parsed: ParsedEvent,
                                              structured: dict[str, Any]) -> None:
    from pipeline.ai.port import Err

    low = _good_scores()
    low["scores"]["style"] = 2
    low["issues"] = ["s1 narrative: 문장이 김 → 나누기", "s2 narrative: 문장이 김 → 나누기"]
    fixed_scene = {**copy.deepcopy(scenario_draft["scenes"][1]), "narrative": "짧게 고쳤어요."}
    gen = ScriptedGenerator("m/gen", [Err("unavailable", "거부", retryable=False), {"scene": fixed_scene}])
    ev = ScriptedGenerator("m/eval", [low, _good_scores()])
    out = run_qa_loop("scenario", "x", scenario_draft, GEN, _scene_deps(gen, ev, parsed, structured))
    assert out.qa_status == "passed" and out.draft["scenes"][1]["narrative"] == "짧게 고쳤어요."
    assert any("장면 s1 개선 실패" in n for n in out.runs[1].normalized)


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
