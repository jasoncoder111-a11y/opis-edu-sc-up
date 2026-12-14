"""OpenAI 호환 Chat Completions 어댑터 (03_PRD F-AI-04). OpenRouter·사내망(vLLM, Ollama 등) 공통.

키는 환경변수에서만 읽고, 오류 메시지·로그에 키를 남기지 않는다.
"""
from __future__ import annotations

import httpx

from .port import Completion, Err, GenerateRequest, Ok, Result

DEFAULT_BASE_URL = "https://openrouter.ai/api/v1"


def _retry_after(headers: httpx.Headers) -> float | None:
    v = headers.get("retry-after")
    try:
        return float(v) if v is not None else None
    except ValueError:
        return None


class OpenAICompatibleGenerator:
    def __init__(
        self,
        *,
        model: str,
        api_key: str,
        base_url: str = DEFAULT_BASE_URL,
        timeout: float = 180.0,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self.model = model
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
                {"role": "user", "content": req.prompt},
            ],
            "temperature": req.temperature,
        }
        if req.json_mode:
            body["response_format"] = {"type": "json_object"}
        try:
            r = self._client.post("/chat/completions", json=body)
        except httpx.TimeoutException:
            return Err("timeout", "응답 시간 초과", retryable=True)
        except httpx.HTTPError as e:
            return Err("unavailable", f"연결 실패: {type(e).__name__}", retryable=True)

        if r.status_code == 429:
            return Err("rate_limit", "요청 한도 초과(429)", retryable=True, retry_after=_retry_after(r.headers))
        if r.status_code >= 500:
            return Err("unavailable", f"서버 오류({r.status_code})", retryable=True, retry_after=_retry_after(r.headers))
        if r.status_code >= 400:
            # 401/403(키), 400(모델·파라미터) 등은 같은 프로필로 다시 시도해도 소용없다 → 다음 프로필로
            return Err("unavailable", f"요청 거부({r.status_code})", retryable=False)
        try:
            data = r.json()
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
