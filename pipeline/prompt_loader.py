"""프롬프트 로더. 프롬프트는 `pipeline/prompts/*.md`로 버전 관리하고, 내용 해시를 prompt_version으로 쓴다."""
from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .ai.port import GenerateRequest
from .config import PROMPTS_DIR


@dataclass(frozen=True)
class Prompt:
    name: str
    text: str

    @property
    def version(self) -> str:
        return hashlib.sha256(self.text.encode("utf-8")).hexdigest()[:12]


def load_prompt(name: str, prompts_dir: Path = PROMPTS_DIR) -> Prompt:
    return Prompt(name=name, text=(prompts_dir / f"{name}.md").read_text(encoding="utf-8"))


def build_request(task: str, payload: dict[str, Any], prompts_dir: Path = PROMPTS_DIR) -> tuple[GenerateRequest, dict[str, str]]:
    """system.md + <task>.md에 입력 JSON을 넣어 요청을 만든다. 두 번째 값은 {프롬프트명: 버전}."""
    system = load_prompt("system", prompts_dir)
    body = load_prompt(task, prompts_dir)
    prompt = body.text.replace("{{input_json}}", json.dumps(payload, ensure_ascii=False, indent=1))
    req = GenerateRequest(task=task, system=system.text, prompt=prompt, payload=payload)
    return req, {system.name: system.version, body.name: body.version}
