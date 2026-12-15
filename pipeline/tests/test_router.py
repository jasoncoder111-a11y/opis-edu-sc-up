"""T2.5 라우터: 우선순위·대체, 백오프, 스로틀, 일일 한도·체크포인트, OpenAI 호환 어댑터(가짜 전송)."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import httpx
import pytest

from pipeline.ai.fake import ScriptedGenerator
from pipeline.ai.openai_compat import OpenAICompatibleGenerator
from pipeline.ai.port import Completion, Err, GenerateRequest, Ok
from pipeline.ai.profiles import ConfigError, openrouter_router
from pipeline.ai.router import (
    AllProfilesFailed,
    DailyLimitReached,
    Profile,
    ResponseCache,
    Router,
    Throttle,
    UsageLedger,
    parse_json_object,
)

REQ = GenerateRequest(task="t", system="sys", prompt="prompt")
RATE = Err("rate_limit", "429", retryable=True)
DOWN = Err("unavailable", "500", retryable=True)
DENIED = Err("unavailable", "401", retryable=False)


def _router(*gens: ScriptedGenerator, purpose: str = "generate", **kw: object) -> tuple[Router, list[float]]:
    sleeps: list[float] = []
    profiles = [Profile(f"p{i}", (purpose,), g.model, i, g) for i, g in enumerate(gens)]
    return Router(profiles=profiles, sleep=sleeps.append, **kw), sleeps  # type: ignore[arg-type]


def test_429가_계속되면_백오프_후_다음_프로필로() -> None:
    a = ScriptedGenerator("m/a", [RATE, RATE, RATE, RATE])
    b = ScriptedGenerator("m/b", [{"ok": 1}])
    r, sleeps = _router(a, b, max_retries=3)
    out = r.generate("generate", REQ)
    assert out.profile == "p1" and out.model == "m/b"
    assert len(a.requests) == 4  # 처음 1회 + 재시도 3회
    assert sleeps == [2.0, 4.0, 8.0]  # 지수 백오프
    assert [c.code for c in r.log if not c.ok] == ["rate_limit"] * 4


def test_Retry_After를_우선한다() -> None:
    a = ScriptedGenerator("m/a", [Err("rate_limit", "429", retryable=True, retry_after=7), {"ok": 1}])
    r, sleeps = _router(a)
    assert r.generate("generate", REQ).profile == "p0"
    assert sleeps == [7]


def test_5xx는_같은_프로필로_재시도() -> None:
    a = ScriptedGenerator("m/a", [DOWN, {"ok": 1}])
    r, sleeps = _router(a)
    assert r.generate("generate", REQ).model == "m/a"
    assert sleeps == [2.0]


def test_재시도_불가_오류는_기다리지_않고_대체() -> None:
    a = ScriptedGenerator("m/a", [DENIED])
    b = ScriptedGenerator("m/b", [{"ok": 1}])
    r, sleeps = _router(a, b)
    assert r.generate("generate", REQ).profile == "p1"
    assert sleeps == [] and len(a.requests) == 1


def test_모두_실패하면_AllProfilesFailed() -> None:
    r, _ = _router(ScriptedGenerator("m/a", [DENIED]), ScriptedGenerator("m/b", [DENIED]))
    with pytest.raises(AllProfilesFailed):
        r.generate("generate", REQ)


def test_용도와_제외_모델로_후보를_고른다() -> None:
    gen = ScriptedGenerator("m/gen", [])
    ev1 = ScriptedGenerator("m/gen", [{"x": 1}])  # 생성과 같은 모델 → 평가에서 제외
    ev2 = ScriptedGenerator("m/other", [{"x": 2}])
    r = Router(profiles=[
        Profile("gen", ("generate",), "m/gen", 1, gen),
        Profile("ev1", ("evaluate",), "m/gen", 1, ev1),
        Profile("ev2", ("evaluate",), "m/other", 2, ev2),
    ], sleep=lambda _s: None)
    out = r.generate("evaluate", REQ, exclude_models=["m/gen"])
    assert out.profile == "ev2" and ev1.requests == []


def test_스로틀은_분당_한도를_넘지_않는다() -> None:
    t = [0.0]
    sleeps: list[float] = []

    def sleep(s: float) -> None:
        sleeps.append(s)
        t[0] += s

    th = Throttle(15, clock=lambda: t[0], sleep=sleep)
    for _ in range(16):
        th.wait()
        t[0] += 1.0  # 호출마다 1초
    assert len(sleeps) == 1 and sleeps[0] == pytest.approx(45.0)


def test_일일_한도에서_멈추고_다음_실행이_캐시로_이어간다(tmp_path: Path) -> None:
    day = datetime(2026, 12, 12, tzinfo=timezone.utc)
    ledger = UsageLedger(1, state_dir=tmp_path / "_state", now=lambda: day)
    cache_path = tmp_path / "calls.jsonl"
    req2 = GenerateRequest(task="t", system="sys", prompt="두 번째")

    g = ScriptedGenerator("m/a", [{"n": 1}, {"n": 2}])
    r = Router([Profile("p", ("generate",), "m/a", 1, g)], ledger=ledger, cache=ResponseCache(cache_path))
    assert json.loads(r.generate("generate", REQ).text) == {"n": 1}
    with pytest.raises(DailyLimitReached):
        r.generate("generate", req2)
    assert json.loads((tmp_path / "_state" / "usage-2026-12-12.json").read_text())["calls"] == 1

    # 다음 날 다시 실행: 첫 요청은 캐시(호출 0회), 두 번째만 실제 호출
    next_day = UsageLedger(1, state_dir=tmp_path / "_state", now=lambda: datetime(2026, 12, 13, tzinfo=timezone.utc))
    g2 = ScriptedGenerator("m/a", [{"n": 2}])
    r2 = Router([Profile("p", ("generate",), "m/a", 1, g2)], ledger=next_day, cache=ResponseCache(cache_path))
    first = r2.generate("generate", REQ)
    assert first.cached and json.loads(first.text) == {"n": 1}
    assert json.loads(r2.generate("generate", req2).text) == {"n": 2}
    assert len(g2.requests) == 1


def test_캐시는_모델별로_구분한다(tmp_path: Path) -> None:
    cache = ResponseCache(tmp_path / "c.jsonl")
    assert ResponseCache.key("fake/generator-v1", REQ) != ResponseCache.key("real/model:free", REQ)


def test_JSON이_아니면_오류를_알려_다시_요청() -> None:
    g = ScriptedGenerator("m/a", ["설명입니다. 죄송", '```json\n{"a": 1}\n```'])
    r, _ = _router(g)
    data, _routed = r.generate_json("generate", REQ)
    assert data == {"a": 1}
    assert "[이전 응답 오류]" in g.requests[1].prompt


def test_parse_json_object() -> None:
    assert parse_json_object('앞말 {"a": [1, 2]} 뒷말') == {"a": [1, 2]}
    with pytest.raises(ValueError):
        parse_json_object("[1, 2]")


# ---------- OpenAI 호환 어댑터 (httpx 가짜 전송, 네트워크 없음) ----------


def _adapter(handler: object) -> OpenAICompatibleGenerator:
    return OpenAICompatibleGenerator(model="vendor/model:free", api_key="test-key-123",
                                     base_url="https://example.invalid/api/v1",
                                     transport=httpx.MockTransport(handler))  # type: ignore[arg-type]


def test_어댑터_성공_요청_형식() -> None:
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["auth"] = request.headers["authorization"]
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json={"model": "vendor/model:free", "choices": [{"message": {"content": '{"ok": true}'}}]})

    res = _adapter(handler).generate(REQ)
    assert res.ok and res.value.text == '{"ok": true}'
    assert seen["url"] == "https://example.invalid/api/v1/chat/completions"
    assert seen["auth"] == "Bearer test-key-123"
    body = seen["body"]
    assert isinstance(body, dict)
    assert body["model"] == "vendor/model:free" and body["response_format"] == {"type": "json_object"}
    assert body["messages"][0] == {"role": "system", "content": "sys"}


def test_어댑터는_finish_reason을_담는다() -> None:
    """응답이 잘렸는지(length) 알아야 장면·선택지가 모자란 원인을 가린다."""
    def handler(_r: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"model": "vendor/model:free",
                                         "choices": [{"message": {"content": '{"ok": true}'}, "finish_reason": "length"}]})

    res = _adapter(handler).generate(REQ)
    assert res.ok and res.value.finish_reason == "length"


def test_잘린_응답은_호출_기록과_캐시에_남는다(tmp_path: Path) -> None:
    gen = ScriptedGenerator("m/gen", [Ok(Completion(text='{"a": 1}', model="m/gen", finish_reason="length"))])
    cache = tmp_path / "calls.jsonl"
    router = Router(profiles=[Profile("gen", ("generate",), "m/gen", 1, gen)], cache=ResponseCache(cache),
                    sleep=lambda _s: None)
    routed = router.generate("generate", REQ)
    assert routed.finish_reason == "length" and router.log[-1].finish_reason == "length"
    again = Router(profiles=[Profile("gen", ("generate",), "m/gen", 1, ScriptedGenerator("m/gen", []))],
                   cache=ResponseCache(cache), sleep=lambda _s: None).generate("generate", REQ)
    assert again.cached and again.finish_reason == "length"  # 체크포인트로 이어가도 남는다


@pytest.mark.parametrize(
    ("status", "code", "retryable"),
    [(429, "rate_limit", True), (500, "unavailable", True), (503, "unavailable", True), (401, "unavailable", False)],
)
def test_어댑터_오류_분류(status: int, code: str, retryable: bool) -> None:
    res = _adapter(lambda r: httpx.Response(status, headers={"retry-after": "3"}, text="err")).generate(REQ)
    assert not res.ok and res.code == code and res.retryable is retryable
    assert "test-key-123" not in res.message  # 키를 메시지에 남기지 않는다
    if status == 429:
        assert res.retry_after == 3.0


def test_어댑터_200_안의_오류와_빈_응답() -> None:
    res = _adapter(lambda r: httpx.Response(200, json={"error": {"code": 429, "message": "x"}})).generate(REQ)
    assert not res.ok and res.code == "rate_limit"
    res = _adapter(lambda r: httpx.Response(200, json={"choices": [{"message": {"content": ""}}]})).generate(REQ)
    assert not res.ok and res.code == "bad_output"


def test_어댑터_시간초과() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    res = _adapter(handler).generate(REQ)
    assert not res.ok and res.code == "timeout" and res.retryable


def test_라우터와_어댑터_429_후_성공() -> None:
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(429, headers={"retry-after": "1"})
        return httpx.Response(200, json={"choices": [{"message": {"content": '{"x": 1}'}}]})

    sleeps: list[float] = []
    r = Router([Profile("or", ("generate",), "vendor/model:free", 1, _adapter(handler))], sleep=sleeps.append)
    data, routed = r.generate_json("generate", REQ)
    assert data == {"x": 1} and sleeps == [1.0] and routed.profile == "or"


def test_키가_없으면_호출하지_않고_설정_오류(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    with pytest.raises(ConfigError):
        openrouter_router(tmp_path, tmp_path / "c.jsonl")


def test_기본_프로필은_생성과_평가_모델이_다르다(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "dummy-not-used")
    r = openrouter_router(tmp_path, tmp_path / "c.jsonl")  # 어댑터만 만들고 호출은 하지 않는다
    gen = {p.model for p in r.candidates("generate")}
    ev = {p.model for p in r.candidates("evaluate")}
    assert gen and ev and not gen & ev
    assert r.throttle is not None and r.throttle.max == 15
    # 장애가 수십 초 이어져도 한 프로필에서 2분까지 기다린다 (run 49212593834: 14초로는 평가 한 회차를 잃었다)
    waits = [r._backoff(n, None) for n in range(r.max_retries)]
    assert 90 <= sum(waits) <= 180 and max(waits) <= 60


def test_어댑터_전체_상한을_넘기면_끊고_다음_프로필로() -> None:
    """처리 중 공백을 계속 보내 간격 한도(timeout)에 걸리지 않는 응답도 전체 상한에서 끊는다 (run 49235606269)."""
    now = [0.0]

    def clock() -> float:
        return now[0]

    class Trickle(httpx.SyncByteStream):
        def __iter__(self):  # type: ignore[no-untyped-def]
            for _ in range(10):
                now[0] += 100.0  # 조각마다 100초 흐른 것으로
                yield b" "

    gen = OpenAICompatibleGenerator(model="m", api_key="k", base_url="https://example.invalid/api/v1", max_seconds=420,
                                    clock=clock, transport=httpx.MockTransport(lambda r: httpx.Response(200, stream=Trickle())))
    res = gen.generate(REQ)
    assert not res.ok and res.code == "timeout" and res.retryable is False
    assert now[0] == 500.0  # 상한(420초)을 넘긴 첫 조각에서 멈춘다


def test_어댑터_앞쪽_공백이_붙은_응답도_읽는다() -> None:
    body = b"\n\n   " + json.dumps({"choices": [{"message": {"content": '{"ok": true}'}, "finish_reason": "stop"}]}).encode()
    res = _adapter(lambda r: httpx.Response(200, content=body)).generate(REQ)
    assert res.ok and res.value.text == '{"ok": true}'


def test_실패_호출의_사유를_로그에_남긴다() -> None:
    """run 49441113126: 평가 bad_output이 코드만 남아 빈 응답인지 JSON이 아닌지 가릴 수 없었다.
    bad_output은 같은 프로필로 다시 시도해 회복한다 (그 실행에서도 재시도 1회로 점수를 받았다)."""
    a = ScriptedGenerator("m/a", [Err("bad_output", "빈 응답", retryable=True), {"ok": 1}])
    r, _ = _router(a, purpose="evaluate")
    out = r.generate("evaluate", REQ)
    assert out.profile == "p0"
    failed = [c for c in r.log if not c.ok]
    assert [(c.code, c.message, c.task) for c in failed] == [("bad_output", "빈 응답", REQ.task)]
