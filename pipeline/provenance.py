"""T2.12 AI 출처 기록 (04_TRD 2-2 ai_provenance, 03_PRD F-DIS-01). 생성물 하나당 1건."""
from __future__ import annotations

from typing import Any

from .qa.loop import QaOutcome
from .schemas import Provenance, SourceRef


def collect_citations(obj: Any) -> list[tuple[str, int]]:
    """JSON 어디에 있든 {document, page} 인용을 모은다."""
    out: list[tuple[str, int]] = []
    if isinstance(obj, dict):
        if isinstance(obj.get("document"), str) and isinstance(obj.get("page"), int):
            out.append((obj["document"], obj["page"]))
        for v in obj.values():
            out += collect_citations(v)
    elif isinstance(obj, list):
        for v in obj:
            out += collect_citations(v)
    return out


def make_provenance(target_type: str, target_id: str, outcome: QaOutcome, generated_at: str, purpose: str = "generate") -> Provenance:
    last = outcome.routed[-1]
    refs = sorted(set(collect_citations(outcome.draft)))
    return Provenance(
        target_type=target_type,
        target_id=target_id,
        model=last.model,
        profile=last.profile,
        purpose=purpose,
        models_used=sorted({r.model for r in outcome.routed} | {m for run in outcome.runs for m in [run.evaluator_model] if m}),
        source_refs=[SourceRef(document=d, page=p) for d, p in refs if d in ("investigation", "grade")],  # type: ignore[arg-type]
        prompt_version=outcome.prompt_versions,
        generated_at=generated_at,
        qa_iterations=outcome.iterations,
        qa_scores=outcome.scores,
        qa_status=outcome.qa_status,  # type: ignore[arg-type]
    )
