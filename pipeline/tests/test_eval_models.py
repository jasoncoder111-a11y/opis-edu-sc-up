"""평가 모델 후보 시험 도구 (호출 없음)."""
from __future__ import annotations

import pytest

from pipeline.ai.fake import FakeGenerator
from pipeline.ai.port import Completion, Err, GenerateRequest, Ok, Result
from pipeline.eval_models import evaluation_requests, main, try_model

from .conftest import EVENT_ID


class Fixed:
    model = "x"

    def __init__(self, res: Result) -> None:
        self.res = res

    def generate(self, req: GenerateRequest) -> Result:
        return self.res


@pytest.fixture(scope="module")
def reqs() -> list[GenerateRequest]:
    return evaluation_requests(EVENT_ID)


def test_평가_입력은_구조화와_시나리오_한_건씩(reqs: list[GenerateRequest]) -> None:
    assert [r.payload["kind"] for r in reqs] == ["structure", "scenario"]
    assert all(r.task == "evaluate" and "citation" in r.payload["rubric"] and r.payload["sources"] for r in reqs)


def test_정상_응답은_점수와_지적_수(reqs: list[GenerateRequest]) -> None:
    r = try_model(FakeGenerator("fake/evaluator-v1"), reqs[1])
    assert r["ok"] and r["kind"] == "scenario" and set(r["scores"]) >= {"citation", "hindsight"}


def test_실패_유형을_구분한다(reqs: list[GenerateRequest]) -> None:
    assert "rate_limit" in try_model(Fixed(Err("rate_limit", "429", True)), reqs[0])["error"]
    assert "형식 오류" in try_model(Fixed(Ok(Completion("평가할 수 없습니다", "x"))), reqs[0])["error"]
    partial = try_model(Fixed(Ok(Completion('{"scores": {"citation": 5}}', "x"))), reqs[0])
    assert not partial["ok"] and "루브릭 항목 누락" in partial["error"]


def test_키가_없으면_호출하지_않는다(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    assert main(["--models", "a:free"]) == 2
