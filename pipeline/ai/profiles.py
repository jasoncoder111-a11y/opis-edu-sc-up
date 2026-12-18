"""AI 프로필 조립 (composition). `--model fake`면 가짜 어댑터, `openrouter`면 profiles.json + 환경변수 키."""
from __future__ import annotations

import json
import os
from pathlib import Path

from ..config import PROFILES_FILE
from .fake import FakeGenerator
from .openai_compat import DEFAULT_BASE_URL, DEFAULT_MAX_SECONDS, OpenAICompatibleGenerator
from .router import Profile, ResponseCache, Router, Throttle, UsageLedger


class ConfigError(Exception):
    """실행 전에 알 수 있는 설정 문제(키 없음 등). 호출은 하지 않는다."""


def fake_router() -> Router:
    """결정적 가짜 프로필 3개 (생성·평가·그림 캡션 모델이 서로 다름). 한도·캐시·스로틀 없음."""
    return Router(
        profiles=[
            Profile("fake-generate", ("generate",), "fake/generator-v1", 1, FakeGenerator("fake/generator-v1")),
            Profile("fake-evaluate", ("evaluate",), "fake/evaluator-v1", 1, FakeGenerator("fake/evaluator-v1")),
            Profile("fake-vision", ("vision",), "fake/vision-v1", 1, FakeGenerator("fake/vision-v1")),
        ],
        sleep=lambda _s: None,
    )


def openrouter_router(state_dir: Path, cache_path: Path, profiles_file: Path = PROFILES_FILE) -> Router:
    """profiles.json을 읽어 실제 OpenAI 호환 어댑터로 라우터를 만든다. 키가 없으면 ConfigError."""
    cfg = json.loads(profiles_file.read_text(encoding="utf-8"))
    defaults = cfg.get("defaults", {})
    profiles: list[Profile] = []
    for p in cfg["profiles"]:
        if not p.get("enabled", True):
            continue
        key_env = p.get("api_key_env", defaults.get("api_key_env", "OPENROUTER_API_KEY"))
        api_key = os.environ.get(key_env, "").strip()
        if not api_key:
            raise ConfigError(f"환경변수 {key_env}가 비어 있습니다 (GitHub Secrets 등록 필요). AI 호출을 하지 않고 종료합니다.")
        gen = OpenAICompatibleGenerator(
            model=p["model"],
            api_key=api_key,
            base_url=p.get("base_url", defaults.get("base_url", DEFAULT_BASE_URL)),
            timeout=float(p.get("timeout", defaults.get("timeout", 180))),
            max_seconds=float(p.get("max_seconds", defaults.get("max_seconds", DEFAULT_MAX_SECONDS))),
        )
        profiles.append(Profile(p["name"], tuple(p["purposes"]), p["model"], int(p.get("priority", 100)), gen))
    if not profiles:
        raise ConfigError("활성 프로필이 없습니다")
    return Router(
        profiles=profiles,
        throttle=Throttle(int(cfg.get("throttle_per_minute", 15))),
        ledger=UsageLedger(int(cfg.get("daily_budget", 800)), state_dir=state_dir),
        cache=ResponseCache(cache_path),
        max_retries=int(cfg.get("max_retries", 3)),
        backoff_base=float(cfg.get("backoff_base", 2.0)),
        backoff_cap=float(cfg.get("backoff_cap", 60.0)),
    )
