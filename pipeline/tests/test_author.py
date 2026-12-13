"""T2.9 author: 장면 수가 모자란 응답은 다시 요청한다 (프롬프트 지시만으로는 안 지켜졌다)."""
from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from pipeline.ai.fake import ScriptedGenerator
from pipeline.ai.router import AllProfilesFailed, Profile, Router
from pipeline.author import count_scenes, generate_scenario
from pipeline.config import EventRef
from pipeline.grounding import PageIndex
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


def test_장면이_모자라면_다시_요청해_채운다(parsed: ParsedEvent, structured: dict[str, Any], ref: EventRef) -> None:
    router, gen = _router([_draft(1), _draft(3)])
    draft, _, _ = generate_scenario(router, "operator", structured, event_brief(ref), PageIndex(parsed))
    assert len(draft["scenes"]) == 3
    assert "scenes가 1개입니다" in gen.requests[1].prompt  # 무엇을 고칠지 알려 주고 다시 묻는다


def test_끝내_모자라면_AllProfilesFailed(parsed: ParsedEvent, structured: dict[str, Any], ref: EventRef) -> None:
    router, _ = _router([_draft(1), _draft(2), _draft(1)])
    with pytest.raises(AllProfilesFailed):
        generate_scenario(router, "operator", structured, event_brief(ref), PageIndex(parsed))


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
