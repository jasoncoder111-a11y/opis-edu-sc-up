"""T2.9 author: 2단계 작성(① 장면 뼈대 → ② 장면마다 선택지). 모자란 응답은 다시 요청한다."""
from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from pipeline.ai.fake import ScriptedGenerator
from pipeline.ai.port import Err
from pipeline.ai.router import AllProfilesFailed, Profile, Router
from pipeline.author import MAX_DECISION_POINTS, count_scenes, decision_points, generate_scenario
from pipeline.config import EventRef
from pipeline.grounding import PageIndex
from pipeline.qa.rules import check_scenario
from pipeline.schemas import ParsedEvent
from pipeline.structure import event_brief

from .conftest import EVENT_ID, FIXED_NOW


def _scene(sid: str) -> dict[str, Any]:
    return {"id": sid, "seq": 1, "asOfSeq": 2, "clockLabel": "10:00", "narrative": "n",
            "visibleInfo": ["v"], "question": "다음 행동은?", "choices": []}


def _draft(n: int) -> dict[str, Any]:
    return {"title": "t", "summary": "s", "difficulty": 2, "causeChain": ["c"], "lessons": ["a", "b", "c"],
            "scenes": [_scene(f"s{i + 1}") for i in range(n)]}


def _router(script: list[Any]) -> tuple[Router, ScriptedGenerator]:
    gen = ScriptedGenerator("m/gen", script)
    return Router(profiles=[Profile("gen", ("generate",), "m/gen", 1, gen)], sleep=lambda _s: None), gen


def _choices(*best: bool) -> dict[str, Any]:
    """장면 하나의 선택지 응답 (②). 모델이 id를 제멋대로 붙여도 파이프라인이 장면 id로 다시 매긴다."""
    return {"choices": [{"id": "x", "label": f"행동 {i}", "isBest": b, "outcomeText": "o", "whyPlausible": "w",
                         "missedCues": "m", "correctAction": "c",
                         "citations": [{"document": "investigation", "page": 5}], "evidence": []}
                        for i, b in enumerate(best or (False, True, False))]}


def test_장면이_모자라면_다시_요청해_채운다(parsed: ParsedEvent, structured: dict[str, Any], ref: EventRef) -> None:
    router, gen = _router([_draft(1), _draft(3), _choices(), _choices(), _choices()])
    draft, _, _ = generate_scenario(router, "operator", structured, event_brief(ref), PageIndex(parsed))
    assert len(draft["scenes"]) == 3
    assert "scenes가 1개입니다" in gen.requests[1].prompt  # 무엇을 고칠지 알려 주고 다시 묻는다


def test_끝내_모자라면_마지막_응답을_받아_검수루프에_맡긴다(parsed: ParsedEvent, structured: dict[str, Any],
                                                        ref: EventRef) -> None:
    """그 직무를 통째로 버리면 검수 대기열에서도 사라진다. 장면 수 부족은 규칙 검사에 다시 걸린다."""
    router, gen = _router([_draft(1), _draft(2), _draft(1), _choices()])
    draft, _, _ = generate_scenario(router, "operator", structured, event_brief(ref), PageIndex(parsed))
    assert len(draft["scenes"]) == 1 and len(gen.requests) == 4
    assert check_scenario(draft, parsed, structured["timeline"])  # 규칙 검사가 장면 수를 다시 지적한다


def test_작성_입력에_장면_후보가_들어간다(parsed: ParsedEvent, structured: dict[str, Any], ref: EventRef) -> None:
    router, gen = _router([_draft(3), _choices(), _choices(), _choices()])
    generate_scenario(router, "operator", structured, event_brief(ref), PageIndex(parsed))
    assert '"decision_points"' in gen.requests[0].prompt


def test_뼈대를_먼저_받고_장면마다_따로_선택지를_받는다(parsed: ParsedEvent, structured: dict[str, Any],
                                                    ref: EventRef) -> None:
    """한 번에 전부 쓰게 하면 장면 1개만 쓰고 끝냈다 (finish_reason=stop). 긴 출력은 장면 하나 분량으로 나눈다."""
    router, gen = _router([_draft(3), _choices(), _choices(), _choices()])
    draft, routed, versions = generate_scenario(router, "operator", structured, event_brief(ref), PageIndex(parsed))
    assert [r.task for r in gen.requests] == ["author_outline", "author_scene", "author_scene", "author_scene"]
    assert [r.payload["scene"]["id"] for r in gen.requests[1:]] == ["s1", "s2", "s3"]
    assert "choices" not in gen.requests[1].payload["scene"] and gen.requests[1].payload["sources"]
    # 앞 장면의 정답을 넘겨 장면마다 다른 판단을 묻게 한다
    assert [len(r.payload["taken_best_labels"]) for r in gen.requests[1:]] == [0, 1, 2]
    assert [c["id"] for c in draft["scenes"][1]["choices"]] == ["s2a", "s2b", "s2c"]
    assert len(routed) == 4 and {"author_outline", "author_scene"} <= set(versions)


def test_선택지가_모자라면_그_장면만_다시_요청한다(parsed: ParsedEvent, structured: dict[str, Any], ref: EventRef) -> None:
    router, gen = _router([_draft(3), {"choices": []}, _choices(), _choices(True, True), _choices(), _choices()])
    draft, _, _ = generate_scenario(router, "operator", structured, event_brief(ref), PageIndex(parsed))
    assert "choices가 0개" in gen.requests[2].prompt and "isBest=true가 2개" in gen.requests[4].prompt
    assert [len(s["choices"]) for s in draft["scenes"]] == [3, 3, 3]


def test_한_장면이_실패해도_남은_장면은_살린다(parsed: ParsedEvent, structured: dict[str, Any], ref: EventRef) -> None:
    router, _ = _router([_draft(3), _choices(), Err("unavailable", "거부", retryable=False), _choices()])
    draft, routed, _ = generate_scenario(router, "operator", structured, event_brief(ref), PageIndex(parsed))
    assert [s["id"] for s in draft["scenes"]] == ["s1", "s2"] and [s["seq"] for s in draft["scenes"]] == [1, 2]
    assert len(routed) == 3


def test_장면이_하나도_안_되면_그_직무는_실패로_남긴다(parsed: ParsedEvent, structured: dict[str, Any],
                                                   ref: EventRef) -> None:
    router, _ = _router([_draft(3)])  # 선택지 요청이 전부 실패
    with pytest.raises(AllProfilesFailed):
        generate_scenario(router, "operator", structured, event_brief(ref), PageIndex(parsed))


def test_장면_후보는_의사결정_지점만_추린다(structured: dict[str, Any]) -> None:
    tl = structured["timeline"]
    dp = decision_points(tl)
    assert dp and len(dp) < len(tl)
    points = [t["seq"] for t in tl if t.get("is_decision_point")]
    assert [x["seq"] for x in dp] == points[:MAX_DECISION_POINTS]  # 많으면 앞에서 자른다
    assert all({"seq", "when", "what"} <= set(x) for x in dp)


def test_scenes_밖_최상위_장면도_센다() -> None:
    """모델이 장면을 최상위 키로 쓴 경우 (정규화가 scenes로 옮긴다) 다시 묻지 않는다."""
    d = {**_draft(2), "s3": _scene("s3")}
    assert count_scenes(d) == 3


def test_한_직무가_실패해도_남은_직무는_처리한다(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from pipeline.ai.profiles import fake_router
    from pipeline import run as run_mod

    real = run_mod.generate_scenario

    def flaky(router: Any, mode: str, *a: Any, **kw: Any) -> Any:
        if mode == "operator":
            raise AllProfilesFailed("generate", ["scenes가 1개입니다"])
        return real(router, mode, *a, **kw)

    monkeypatch.setattr(run_mod, "generate_scenario", flaky)
    summary = run_mod.run_event(EVENT_ID, fake_router(), tmp_path, now=lambda: FIXED_NOW,
                                job_modes=("operator", "maintenance"))
    assert "operator" not in summary.scenarios and "maintenance" in summary.scenarios
    assert any("operator 시나리오 작성 실패" in e for e in summary.errors)
