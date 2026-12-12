"""T2.11 AI 검수루프 (04_TRD 6-1).

    generate ─▶ 규칙 검사 ─(실패)─▶ refine (LLM 평가 생략)
                    │(통과)
                    ▼
                 evaluate(생성과 다른 모델) ─(미달)─▶ refine
                    │(통과선 이상)
                    ▼
                 qa_status=passed  (사람 검수 대기)
    최대 max_rounds회 평가, 그래도 미달이면 needs_attention.

의존성은 함수 인자로 주입한다 (runQaLoop(deps) 패턴, 04_TRD 14.2 DIP).
"""
from __future__ import annotations

import json
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from ..ai.router import AllProfilesFailed, Routed, Router
from ..config import RUBRICS_FILE
from ..prompt_loader import build_request
from ..schemas import Evaluation, QaRun

Rules = Callable[[dict[str, Any]], list[str]]
SourcesFor = Callable[[dict[str, Any]], list[dict[str, Any]]]
Now = Callable[[], str]


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def load_rubric(kind: str, path: Path = RUBRICS_FILE) -> dict[str, dict[str, Any]]:
    return json.loads(path.read_text(encoding="utf-8"))[kind]


def failed_criteria(scores: dict[str, int], rubric: dict[str, dict[str, Any]]) -> list[str]:
    """통과선 미달 항목. 점수가 빠진 항목도 미달로 본다 (평가자의 '통과' 주장은 믿지 않는다)."""
    out = []
    for key, spec in rubric.items():
        v = scores.get(key)
        if not isinstance(v, int) or v < int(spec["min"]):
            out.append(f"{key}({spec.get('label', key)}): {v} < {spec['min']}")
    return out


@dataclass
class QaDeps:
    router: Router
    kind: str  # "structure" | "scenario" → 루브릭·refine 프롬프트 선택
    rules: Rules
    sources_for: SourcesFor  # 초안이 인용한 쪽 원문
    context: dict[str, Any] = field(default_factory=dict)  # refine에 함께 넘길 맥락(직무 모드 등)
    rubric: dict[str, dict[str, Any]] | None = None
    now: Now = utc_now


@dataclass
class QaOutcome:
    draft: dict[str, Any]
    qa_status: str
    iterations: int
    runs: list[QaRun]
    scores: dict[str, int] | None
    routed: list[Routed]  # 이 항목에 쓰인 모든 생성·개선 응답
    prompt_versions: dict[str, str]


def _evaluate(deps: QaDeps, rubric: dict[str, Any], draft: dict[str, Any], generator_model: str) -> tuple[Evaluation, Routed, dict[str, str]]:
    payload = {
        "kind": deps.kind,
        "rubric": rubric,
        "draft": draft,
        "sources": deps.sources_for(draft),
        **{k: v for k, v in deps.context.items() if k in ("job_mode", "job_mode_guide")},
    }
    req, versions = build_request("evaluate", payload)
    ev, routed = deps.router.generate_json(
        "evaluate", req, exclude_models=[generator_model], validate=Evaluation.model_validate
    )
    return ev, routed, versions


def _refine(deps: QaDeps, draft: dict[str, Any], problems: list[str], evaluation: Evaluation | None) -> tuple[dict[str, Any], Routed, dict[str, str]]:
    payload = {
        "draft": draft,
        "rule_problems": problems,
        "evaluation": evaluation.model_dump() if evaluation else None,
        "sources": deps.sources_for(draft),
        **deps.context,
    }
    req, versions = build_request(f"refine_{deps.kind}", payload)
    new, routed = deps.router.generate_json("generate", req)
    return new, routed, versions


def run_qa_loop(
    target_type: str,
    target_id: str,
    draft: dict[str, Any],
    generated_by: Routed,
    deps: QaDeps,
    prompt_versions: dict[str, str] | None = None,
    max_rounds: int = 3,
) -> QaOutcome:
    rubric = deps.rubric or load_rubric(deps.kind)
    runs: list[QaRun] = []
    routed = [generated_by]
    versions = dict(prompt_versions or {})
    current, gen = draft, generated_by
    scores: dict[str, int] | None = None
    for rnd in range(1, max_rounds + 1):
        problems = deps.rules(current)
        evaluation: Evaluation | None = None
        ev_routed: Routed | None = None
        passed = False
        if not problems:
            try:
                evaluation, ev_routed, v = _evaluate(deps, rubric, current, gen.model)
                versions.update(v)
                scores = evaluation.scores
                below = failed_criteria(evaluation.scores, rubric)
                passed = not below
                if below:
                    evaluation = evaluation.model_copy(update={"issues": [*evaluation.issues, *below]})
            except AllProfilesFailed as e:
                problems = [f"평가 불가: {e}"]
        runs.append(QaRun(
            target_type=target_type,
            target_id=target_id,
            iteration=rnd,
            generator_profile=gen.profile,
            generator_model=gen.model,
            evaluator_profile=ev_routed.profile if ev_routed else None,
            evaluator_model=ev_routed.model if ev_routed else None,
            rule_problems=problems,
            scores=evaluation.scores if evaluation else None,
            feedback=(evaluation.feedback + ("\n" + "\n".join(evaluation.issues) if evaluation.issues else "")) if evaluation else None,
            passed=passed,
            created_at=deps.now(),
        ))
        if passed:
            return QaOutcome(current, "passed", rnd, runs, scores, routed, versions)
        if rnd == max_rounds or any(p.startswith("평가 불가") for p in problems):
            break
        try:
            current, gen, v = _refine(deps, current, problems, evaluation)
        except AllProfilesFailed:
            break
        versions.update(v)
        routed.append(gen)
    return QaOutcome(current, "needs_attention", len(runs), runs, scores, routed, versions)
