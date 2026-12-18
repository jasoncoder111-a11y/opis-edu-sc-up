"""OpenAI 호환 Chat Completions 어댑터 (03_PRD F-AI-04). OpenRouter·사내망(vLLM, Ollama 등) 공통.

키는 환경변수에서만 읽고, 오류 메시지·로그에 키를 남기지 않는다.
"""
from __future__ import annotations

import json
import time
from collections.abc import Callable

import httpx

from .port import Completion, Err, GenerateRequest, Ok, Result

DEFAULT_BASE_URL = "https://openrouter.ai/api/v1"
# 호출 하나의 전체 상한(초). httpx의 timeout은 바이트 사이 간격만 재서, 처리 중 연결 유지용 공백을 보내는
# 제공자는 끝없이 붙잡는다(run 49235606269: 1707초 뒤 빈 응답). 정상 호출 최장 287초(run 49222790295)의 약 1.5배.
DEFAULT_MAX_SECONDS = 420.0


def _retry_after(headers: httpx.Headers) -> float | None:
    v = headers.get("retry-after")
    try:
        return float(v) if v is not None else None
    except ValueError:
        return None


def _user_content(req: GenerateRequest) -> object:
    """그림이 있으면 OpenAI 호환 멀티모달 형식(text + image_url 조각), 없으면 글자 그대로."""
    if not req.images:
        return req.prompt
    parts: list[dict[str, object]] = [{"type": "text", "text": req.prompt}]
    parts += [{"type": "image_url", "image_url": {"url": url}} for url in req.images]
    return parts


class OpenAICompatibleGenerator:
    def __init__(
        self,
        *,
        model: str,
        api_key: str,
        base_url: str = DEFAULT_BASE_URL,
        timeout: float = 180.0,
        max_seconds: float = DEFAULT_MAX_SECONDS,
        transport: httpx.BaseTransport | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.model = model
        self._max_seconds = max_seconds
        self._clock = clock
        self._client = httpx.Client(
            base_url=base_url.rstrip("/"),
            timeout=timeout,
            transport=transport,
            headers={"Authorization": f"Bearer {api_key}", "X-Title": "OPIS-EDU pipeline"},
        )

    def generate(self, req: GenerateRequest) -> Result:
        body: dict[str, object] = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": req.system},
                {"role": "user", "content": _user_content(req)},
            ],
            "temperature": req.temperature,
        }
        if req.json_mode:
            body["response_format"] = {"type": "json_object"}
        deadline = self._clock() + self._max_seconds
        try:
            with self._client.stream("POST", "/chat/completions", json=body) as r:
                if r.status_code == 429:
                    return Err("rate_limit", "요청 한도 초과(429)", retryable=True, retry_after=_retry_after(r.headers))
                if r.status_code >= 500:
                    return Err("unavailable", f"서버 오류({r.status_code})", retryable=True,
                               retry_after=_retry_after(r.headers))
                if r.status_code >= 400:
                    # 401/403(키), 400(모델·파라미터) 등은 같은 프로필로 다시 시도해도 소용없다 → 다음 프로필로
                    return Err("unavailable", f"요청 거부({r.status_code})", retryable=False)
                parts: list[bytes] = []
                for chunk in r.iter_bytes():
                    parts.append(chunk)
                    if self._clock() > deadline:
                        # 같은 모델로 다시 기다리면 재시도마다 상한만큼 또 잃는다 → 재시도하지 않고 다음 프로필로
                        return Err("timeout", f"응답 시간 초과(전체 {self._max_seconds:.0f}초)", retryable=False)
        except httpx.TimeoutException:
            return Err("timeout", "응답 시간 초과", retryable=True)
        except httpx.HTTPError as e:
            return Err("unavailable", f"연결 실패: {type(e).__name__}", retryable=True)
        try:
            data = json.loads(b"".join(parts))  # 앞뒤 공백(연결 유지용)은 JSON 파서가 무시한다
        except ValueError:
            return Err("bad_output", "JSON이 아닌 응답", retryable=True)
        # OpenRouter는 200 안에 error를 담아 보내기도 한다
        if isinstance(data, dict) and data.get("error"):
            code = (data["error"] or {}).get("code") if isinstance(data["error"], dict) else None
            if code == 429:
                return Err("rate_limit", "요청 한도 초과(본문)", retryable=True)
            return Err("unavailable", f"제공자 오류({code})", retryable=True)
        try:
            choice = data["choices"][0]
            text = choice["message"]["content"]
        except (KeyError, IndexError, TypeError):
            return Err("bad_output", "choices가 없는 응답", retryable=True)
        if not text:
            return Err("bad_output", "빈 응답", retryable=True)
        finish = choice.get("finish_reason") if isinstance(choice, dict) else None
        return Ok(Completion(text=text, model=str(data.get("model") or self.model),
                             finish_reason=str(finish) if finish else None))
