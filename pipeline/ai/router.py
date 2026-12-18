"""T2.5 AI 프로필 라우터 (04_TRD 8절, 6-1 한도 관리).

- 용도(generate/evaluate)별 활성 프로필을 우선순위 순서로 시도, 실패·한도 초과 시 다음 프로필(fallback)
- 스로틀: 분당 N회(기본 15) 이하
- 429·5xx·시간 초과: 지수 백오프로 재시도(Retry-After 우선)
- 일일 체크포인트: 날짜별 호출 수(usage-YYYY-MM-DD.json)와 응답 캐시(calls.jsonl).
  일일 예산을 다 쓰면 DailyLimitReached → 다음 실행이 캐시를 읽어 이어서 처리한다.
"""
from __future__ import annotations

import hashlib
import json
import re
import time
from collections import deque
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field, replace
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .port import Completion, GenerateRequest, TextGenerator

Clock = Callable[[], float]
Sleep = Callable[[float], None]


@dataclass
class Profile:
    name: str
    purposes: tuple[str, ...]
    model: str
    priority: int
    generator: TextGenerator
    enabled: bool = True


@dataclass(frozen=True)
class Routed:
    """라우터를 거친 응답. 출처 기록(T2.12)에 프로필·모델을 남긴다."""

    text: str
    model: str
    profile: str
    cached: bool = False
    finish_reason: str | None = None


class DailyLimitReached(Exception):
    """오늘 쓸 수 있는 호출을 모두 썼다. 다음 실행에서 이어서 처리한다."""


class AllProfilesFailed(Exception):
    def __init__(self, purpose: str, errors: list[str]) -> None:
        super().__init__(f"'{purpose}' 용도의 모든 프로필 실패: " + "; ".join(errors))
        self.errors = errors


class Throttle:
    """슬라이딩 윈도(60초) 안에서 max_per_minute회를 넘지 않게 기다린다."""

    def __init__(self, max_per_minute: int, clock: Clock = time.monotonic, sleep: Sleep = time.sleep) -> None:
        self.max = max_per_minute
        self.clock, self.sleep = clock, sleep
        self._calls: deque[float] = deque()

    def wait(self) -> None:
        now = self.clock()
        while self._calls and now - self._calls[0] >= 60:
            self._calls.popleft()
        if len(self._calls) >= self.max:
            delay = 60 - (now - self._calls[0])
            if delay > 0:
                self.sleep(delay)
            now = self.clock()
            while self._calls and now - self._calls[0] >= 60:
                self._calls.popleft()
        self._calls.append(self.clock())


class UsageLedger:
    """날짜(UTC)별 호출 수. 파일이 있으면 실행 사이에도 이어진다 (OpenRouter 무료 한도는 UTC 자정 초기화)."""

    def __init__(self, daily_budget: int, state_dir: Path | None = None, now: Callable[[], datetime] | None = None) -> None:
        self.daily_budget = daily_budget
        self.state_dir = state_dir
        self._now = now or (lambda: datetime.now(timezone.utc))
        self._mem: dict[str, int] = {}

    def _day(self) -> str:
        return self._now().strftime("%Y-%m-%d")

    def _path(self, day: str) -> Path | None:
        return self.state_dir / f"usage-{day}.json" if self.state_dir else None

    def used(self) -> int:
        day = self._day()
        p = self._path(day)
        if p and p.exists():
            return int(json.loads(p.read_text(encoding="utf-8")).get("calls", 0))
        return self._mem.get(day, 0)

    def remaining(self) -> int:
        return self.daily_budget - self.used()

    def add(self) -> None:
        day = self._day()
        n = self.used() + 1
        self._mem[day] = n
        p = self._path(day)
        if p:
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(json.dumps({"date": day, "calls": n}), encoding="utf-8")


class ResponseCache:
    """모델 + 프롬프트 해시 → 응답. 이어서 처리할 때 같은 호출을 다시 하지 않는다."""

    def __init__(self, path: Path | None) -> None:
        self.path = path
        self._data: dict[str, dict[str, str]] = {}
        if path and path.exists():
            for line in path.read_text(encoding="utf-8").splitlines():
                if line.strip():
                    rec = json.loads(line)
                    self._data[rec["key"]] = rec

    @staticmethod
    def key(model: str, req: GenerateRequest) -> str:
        h = hashlib.sha256()
        for part in (model, req.task, req.system, req.prompt, str(req.temperature), str(req.json_mode)):
            h.update(part.encode("utf-8"))
            h.update(b"\x00")
        for image in req.images:  # 그림이 없으면 예전 키와 같다 (기존 캐시 유지)
            h.update(hashlib.sha256(image.encode("utf-8")).digest())
            h.update(b"\x01")
        return h.hexdigest()

    def get(self, key: str) -> dict[str, str] | None:
        return self._data.get(key)

    def put(self, key: str, profile: str, completion: Completion) -> None:
        rec = {"key": key, "profile": profile, "model": completion.model, "text": completion.text,
               "finish_reason": completion.finish_reason or ""}
        self._data[key] = rec
        if self.path:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            with self.path.open("a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")


@dataclass
class CallLog:
    purpose: str
    task: str
    profile: str
    model: str
    ok: bool
    code: str | None = None
    cached: bool = False
    finish_reason: str | None = None  # "length"면 응답이 잘린 것 (장면이 모자란 원인 판별용)
    seconds: float = 0.0  # 응답까지 걸린 시간 (실행이 시간 제한에 걸리는 원인 판별용)
    message: str | None = None  # 실패 사유 (bad_output이 빈 응답인지·JSON이 아닌지 등, run 49441113126에서 코드만 남아 원인을 못 가렸다)


@dataclass
class Router:
    profiles: list[Profile]
    throttle: Throttle | None = None
    ledger: UsageLedger | None = None
    cache: ResponseCache = field(default_factory=lambda: ResponseCache(None))
    sleep: Sleep = time.sleep
    max_retries: int = 3
    backoff_base: float = 2.0
    backoff_cap: float = 60.0
    log: list[CallLog] = field(default_factory=list)

    def candidates(self, purpose: str, exclude_models: Iterable[str] = ()) -> list[Profile]:
        excluded = set(exclude_models)
        return sorted(
            (p for p in self.profiles if p.enabled and purpose in p.purposes and p.model not in excluded),
            key=lambda p: p.priority,
        )

    def _backoff(self, attempt: int, retry_after: float | None) -> float:
        if retry_after is not None:
            return min(self.backoff_cap, retry_after)
        return min(self.backoff_cap, self.backoff_base * (2**attempt))

    def generate(self, purpose: str, req: GenerateRequest, exclude_models: Iterable[str] = ()) -> Routed:
        cands = self.candidates(purpose, exclude_models)
        if not cands:
            raise AllProfilesFailed(purpose, ["사용 가능한 프로필 없음"])
        for p in cands:  # 이전 실행의 응답이 있으면 호출하지 않는다 (체크포인트)
            hit = self.cache.get(ResponseCache.key(p.model, req))
            if hit:
                fin = hit.get("finish_reason") or None
                self.log.append(CallLog(purpose, req.task, p.name, hit["model"], True, cached=True, finish_reason=fin))
                return Routed(text=hit["text"], model=hit["model"], profile=p.name, cached=True, finish_reason=fin)
        errors: list[str] = []
        for p in cands:
            for attempt in range(self.max_retries + 1):
                if self.ledger is not None and self.ledger.remaining() <= 0:
                    raise DailyLimitReached(f"일일 예산 {self.ledger.daily_budget}회 소진")
                if self.throttle is not None:
                    self.throttle.wait()
                if self.ledger is not None:
                    self.ledger.add()
                started = time.monotonic()
                res = p.generator.generate(req)
                took = round(time.monotonic() - started, 1)
                if res.ok:
                    self.log.append(CallLog(purpose, req.task, p.name, res.value.model, True,
                                            finish_reason=res.value.finish_reason, seconds=took))
                    self.cache.put(ResponseCache.key(p.model, req), p.name, res.value)
                    return Routed(text=res.value.text, model=res.value.model, profile=p.name,
                                  finish_reason=res.value.finish_reason)
                self.log.append(CallLog(purpose, req.task, p.name, p.model, False, res.code, seconds=took,
                                        message=res.message))
                errors.append(f"{p.name}: {res.code} {res.message}")
                if not res.retryable:
                    break
                if attempt < self.max_retries:
                    self.sleep(self._backoff(attempt, res.retry_after))
        raise AllProfilesFailed(purpose, errors)

    def generate_json(
        self,
        purpose: str,
        req: GenerateRequest,
        exclude_models: Iterable[str] = (),
        validate: Callable[[Any], Any] | None = None,
        max_bad_output: int = 2,
    ) -> tuple[Any, Routed]:
        """JSON 객체를 돌려받는다. 파싱(·validate) 실패 시 오류를 알려 주고 다시 요청한다."""
        cur = req
        last_error = ""
        for _ in range(max_bad_output + 1):
            routed = self.generate(purpose, cur, exclude_models)
            try:
                data = parse_json_object(routed.text)
                return (validate(data) if validate else data), routed
            except (ValueError, TypeError) as e:
                last_error = str(e)[:300]
                cur = replace(
                    req,
                    prompt=req.prompt
                    + f"\n\n[이전 응답 오류] {last_error}\n설명 없이 지시한 형식의 JSON 객체 하나만 다시 출력하세요.",
                )
        raise AllProfilesFailed(purpose, [f"JSON 응답 실패: {last_error}"])


_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.MULTILINE)


def parse_json_object(text: str) -> dict[str, Any]:
    """모델 응답에서 JSON 객체를 꺼낸다 (코드 펜스·앞뒤 설명 허용)."""
    s = _FENCE.sub("", text.strip())
    try:
        data = json.loads(s)
    except json.JSONDecodeError:
        start, end = s.find("{"), s.rfind("}")
        if start < 0 or end <= start:
            raise ValueError("JSON 객체를 찾을 수 없음") from None
        try:
            data = json.loads(s[start : end + 1])
        except json.JSONDecodeError as e:
            raise ValueError(f"JSON 파싱 실패: {e}") from None
    if not isinstance(data, dict):
        raise ValueError("JSON 객체(dict)가 아님")
    return data
