"""사건 1건을 전 단계로 처리하고 pipeline/out/<event>/에 JSON을 쓴다.

출력:
  parsed.json               쪽별 텍스트·섹션 (T2.3)
  structured.json           메타·타임라인·원인·조치·교훈 (T2.8, status=draft)
  scenarios/<mode>.json     앱 Scenario 모양 (T2.9, status=draft)
  scenarios/<mode>.anchors.json  장면별 시점(as_of_seq)
  qa_runs.json              검수루프 회차별 기록 (T2.11)
  provenance.json           생성물별 출처 (T2.12)
  run.json                  실행 요약 (호출 수·상태)
"""
from __future__ import annotations

import json
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .ai.router import Router
from .author import export_scenario, generate_scenario, scenario_id, JOB_MODE_GUIDE, structured_for_author
from .config import JOB_MODES, EventRef, load_event
from .parse import parse_event
from .provenance import collect_citations, make_provenance
from .qa.loop import QaDeps, run_qa_loop, utc_now
from .qa.rules import check_scenario, check_structure
from .schemas import AuthorDraft, ParsedEvent, Provenance, QaRun, StructuredEvent
from .structure import event_brief, generate_structure, pages_text


def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


@dataclass
class RunSummary:
    event_id: str
    out_dir: str
    structure_status: str | None = None
    scenarios: dict[str, str] = field(default_factory=dict)  # job_mode → qa_status
    calls: int = 0
    cached_calls: int = 0
    errors: list[str] = field(default_factory=list)


def _sources_for(parsed: ParsedEvent) -> Callable[[dict[str, Any]], list[dict[str, Any]]]:
    def f(draft: dict[str, Any]) -> list[dict[str, Any]]:
        return pages_text(parsed, collect_citations(draft))

    return f


def run_event(
    event_id: str,
    router: Router,
    out_dir: Path,
    *,
    job_modes: tuple[str, ...] = JOB_MODES,
    max_rounds: int = 3,
    now: Callable[[], str] = utc_now,
    ref: EventRef | None = None,
) -> RunSummary:
    ref = ref or load_event(event_id)
    out = out_dir / ref.id
    summary = RunSummary(event_id=ref.id, out_dir=str(out))
    qa_runs: list[QaRun] = []
    provenance: list[Provenance] = []

    try:
        # T2.3 parse
        parsed = parse_event(ref)
        write_json(out / "parsed.json", parsed.model_dump())

        # T2.8 structure + T2.11 검수루프
        st_draft, st_routed, st_versions = generate_structure(router, ref, parsed)
        st_deps = QaDeps(router, "structure", lambda d: check_structure(d, parsed), _sources_for(parsed),
                         context={"event": event_brief(ref)}, now=now)
        st_out = run_qa_loop("event_structure", ref.id, st_draft, st_routed[-1], st_deps, st_versions, max_rounds)
        st_out.routed[:0] = st_routed[:-1]
        structured = {**st_out.draft, "event_id": ref.id, "status": "draft",
                      "qa_status": st_out.qa_status, "qa_iterations": st_out.iterations}
        write_json(out / "structured.json", structured)
        qa_runs += st_out.runs
        provenance.append(make_provenance("event_structure", ref.id, st_out, now()))
        summary.structure_status = st_out.qa_status

        try:
            StructuredEvent.model_validate(structured)
        except Exception as e:  # 구조화가 끝내 스키마를 못 맞추면 시나리오를 만들 수 없다
            summary.errors.append(f"구조화 결과가 스키마를 통과하지 못해 시나리오 생성을 건너뜀: {type(e).__name__}")
            return summary

        # T2.9 author + T2.11 검수루프 (직무 모드별)
        timeline = structured["timeline"]
        for mode in job_modes:
            sid = scenario_id(ref.id, mode)
            draft, routed, versions = generate_scenario(router, mode, structured, event_brief(ref))
            deps = QaDeps(
                router, "scenario", lambda d: check_scenario(d, parsed, timeline), _sources_for(parsed),
                context={"job_mode": mode, "job_mode_guide": JOB_MODE_GUIDE[mode],
                         "structured": structured_for_author(structured)},
                now=now,
            )
            outcome = run_qa_loop("scenario", sid, draft, routed, deps, versions, max_rounds)
            qa_runs += outcome.runs
            summary.scenarios[mode] = outcome.qa_status
            try:
                app, anchors = export_scenario(AuthorDraft.model_validate(outcome.draft), ref.id, mode, outcome.qa_status)
            except Exception as e:
                summary.errors.append(f"{mode} 시나리오가 스키마를 통과하지 못함: {type(e).__name__}")
                write_json(out / "scenarios" / f"{mode}.invalid.json", outcome.draft)
            else:
                write_json(out / "scenarios" / f"{mode}.json", app)
                write_json(out / "scenarios" / f"{mode}.anchors.json", anchors)
            provenance.append(make_provenance("scenario", sid, outcome, now()))
    finally:
        summary.calls = sum(1 for c in router.log if not c.cached)
        summary.cached_calls = sum(1 for c in router.log if c.cached)
        write_json(out / "qa_runs.json", [r.model_dump() for r in qa_runs])
        write_json(out / "provenance.json", [p.model_dump() for p in provenance])
        write_json(out / "run.json", {**summary.__dict__, "call_log": [c.__dict__ for c in router.log]})
    return summary
