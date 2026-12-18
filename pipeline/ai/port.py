"""AI 포트 (04_TRD 14.2 LSP·ISP).

모든 TextGenerator 구현은 같은 계약을 지킨다: 실패해도 예외 대신 Err(code, ...)를 돌려준다.
라우터는 구현 종류(OpenRouter·사내망·가짜)와 무관하게 재시도·대체(fallback)를 한다.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal, Protocol

ErrorCode = Literal["rate_limit", "timeout", "bad_output", "unavailable"]


@dataclass(frozen=True)
class GenerateRequest:
    """task: 프롬프트 이름(structure_timeline 등). payload: 프롬프트에 넣은 입력(가짜 어댑터가 읽는다).

    images: 사용자 메시지에 붙일 그림(`data:image/...;base64,...` URL). vision 용도(T2.10)만 쓴다.
    서명 URL 대신 바이트를 보내 비공개 버킷 주소가 외부 제공자에게 넘어가지 않게 한다.
    """

    task: str
    system: str
    prompt: str
    payload: dict[str, Any] = field(default_factory=dict, compare=False)
    temperature: float = 0.2
    json_mode: bool = True
    images: tuple[str, ...] = field(default=(), compare=False, repr=False)


@dataclass(frozen=True)
class Completion:
    text: str
    model: str
    finish_reason: str | None = None  # "stop" | "length"(잘림) | … 제공자 값 그대로


@dataclass(frozen=True)
class Ok:
    value: Completion
    ok: Literal[True] = True


@dataclass(frozen=True)
class Err:
    code: ErrorCode
    message: str
    retryable: bool
    retry_after: float | None = None
    ok: Literal[False] = False


Result = Ok | Err


class TextGenerator(Protocol):
    model: str

    def generate(self, req: GenerateRequest) -> Result: ...
