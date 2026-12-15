"""사건 1건을 전 단계로 처리하고 pipeline/out/<event>/에 JSON을 쓴다.

출력:
  parsed.json               쪽별 텍스트·섹션 (T2.3)
  structured.json           메타·타임라인·원인·조치·교훈 (T2.8, status=draft)
  scenarios/<mode>.json     앱 Scenario 모양 (T2.9, status=draft)
  scenarios/<mode>.anchors.json  장면별 시점(as_of_seq)
  scenarios/<mode>.evidence.json 선택지별 원문 발췌(evidence, 검수 화면용)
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

from .ai.router import AllProfilesFailed, Router
from .feedback import read_notes
from .author import (
    post_investigation_findings,
    AUTHOR_SOURCE_BUDGET,
    decision_points,
    JOB_MODE_GUIDE,
    export_scenario,
    generate_scenario,
    scenario_evidence,
    scenario_id,
    scenario_schema,
    structured_for_author,
)
from .config import JOB_MODES, EventRef, load_event
from .grounding import PageIndex, budget_sources
from .normalize import normalize_scenario, normalize_structure
from .parse import parse_event
from .provenance import collect_citations, make_provenance
from .qa.loop import QaDeps, run_qa_loop, utc_now
from .qa.rules import (
    check_scenario,
    check_structure,
    scenario_warnings,
    scene_limits,
    structure_warnings,
)
from .schemas import AuthorDraft, Provenance, QaRun, StructuredEvent
from .structure import event_brief, generate_structure, structure_schema

# 평가 입력 원문 분량 상한 (초안이 인용한 쪽, 많이 인용된 쪽부터)
EVAL_SOURCE_BUDGET = 30000


def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


@dataclass
class RunSummary:
    event_id: str
    out_dir: str
    structure_status: str | None = None
    scenarios: dict[str, str] = field(default_factory=dict)  # job_mode → qa_status
    selected_rounds: dict[str, int] = field(default_factory=dict)  # needs_attention 항목에 남긴 초안의 회차
    calls: int = 0
    cached_calls: int = 0
    errors: list[str] = field(default_factory=list)


def _sources_for(index: PageIndex, extra_refs: list[tuple[str, int]] | None = None,
                 budget: int = EVAL_SOURCE_BUDGET) -> Callable[[dict[str, Any]], list[dict[str, Any]]]:
    """초안이 인용한 쪽 원문. extra_refs(작성자가 인용할 수 있는 쪽)를 주면 그 쪽도 함께 (인용 쪽 우선)."""
    def f(draft: dict[str, Any]) -> list[dict[str, Any]]:
        cited = collect_citations(draft)
        return budget_sources(index, cited + cited + (extra_refs or []), budget)

    return f


def fixed_metadata(ref: EventRef) -> dict[str, Any]:
    """원천 목록(index.csv) 값: AI가 바꾸지 못하게 정규화 때 되돌린다."""
    return {**event_brief(ref), "agenda_no": ref.agenda_no}


def timeline_brief(timeline: list[dict[str, Any]]) -> list[str]:
    return [f"{t.get('seq')}. {t.get('date')} {t.get('time_label') or ''} {t.get('description')}" for t in timeline]


def _scenario_extra(timeline: list[dict[str, Any]]) -> Callable[[dict[str, Any]], dict[str, Any]]:
    def f(draft: dict[str, Any]) -> dict[str, Any]:
        seqs = [s.get("asOfSeq", s.get("as_of_seq")) for s in draft.get("scenes") or [] if isinstance(s, dict)]
        return {"scene_limits": scene_limits(timeline, [int(x) for x in seqs if isinstance(x, int)])}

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
        index = PageIndex(parsed)

        # T2.8 structure + T2.11 검수루프
        st_draft, st_routed, st_versions = generate_structure(router, ref, parsed)
        fixed = fixed_metadata(ref)
        st_deps = QaDeps(router, "structure", lambda d: check_structure(d, parsed), _sources_for(index),
                         context={"event": event_brief(ref), "output_schema": structure_schema()}, now=now,
                         normalize=lambda d: normalize_structure(d, fixed, index),
                         warnings=lambda d: structure_warnings(d, index))
        st_out = run_qa_loop("event_structure", ref.id, st_draft, st_routed[-1], st_deps, st_versions, max_rounds)
        st_out.routed[:0] = st_routed[:-1]
        structured = {**st_out.draft, "event_id": ref.id, "status": "draft",
                      "qa_status": st_out.qa_status, "qa_iterations": st_out.iterations}
        write_json(out / "structured.json", structured)
        qa_runs += st_out.runs
        provenance.append(make_provenance("event_structure", ref.id, st_out, now()))
        summary.structure_status = st_out.qa_status
        if st_out.qa_status != "passed":
            summary.selected_rounds["structure"] = st_out.best_iteration

        try:
            StructuredEvent.model_validate(structured)
        except Exception as e:  # 구조화가 끝내 스키마를 못 맞추면 시나리오를 만들 수 없다
            summary.errors.append(f"구조화 결과가 스키마를 통과하지 못해 시나리오 생성을 건너뜀: {type(e).__name__}")
            return summary

        # T2.9 author + T2.11 검수루프 (직무 모드별)
        timeline = structured["timeline"]
        notes = read_notes(out)  # 사람 검수 반려 사유 (pipeline.feedback이 미리 써 둔 파일, 없으면 빈 값)
        for mode in job_modes:
            sid = scenario_id(ref.id, mode)
            try:
                draft, routed, versions = generate_scenario(router, mode, structured, event_brief(ref), index,
                                                            reviewer_notes=notes.get(mode))
            except AllProfilesFailed as e:  # 한 직무가 실패해도 남은 직무는 처리한다
                summary.errors.append(f"{mode} 시나리오 작성 실패: {e}")
                continue
            allowed = collect_citations(structured_for_author(structured))
            deps = QaDeps(
                router, "scenario", lambda d: check_scenario(d, parsed, timeline), _sources_for(index),
                context={"job_mode": mode, "job_mode_guide": JOB_MODE_GUIDE[mode], "output_schema": scenario_schema(),
                         "timeline_brief": timeline_brief(timeline),
                         "decision_points": decision_points(timeline),
                         "structured": structured_for_author(structured),
                         "post_investigation_findings": post_investigation_findings(structured),
                         **({"reviewer_notes": notes[mode]} if notes.get(mode) else {})},
                now=now,
                normalize=lambda d: normalize_scenario(d, index, timeline),
                warnings=lambda d: scenario_warnings(d, index),
                extra_for=_scenario_extra(timeline),
                eval_context_keys=("job_mode", "job_mode_guide", "timeline_brief"),
                refine_sources_for=_sources_for(index, allowed, AUTHOR_SOURCE_BUDGET),
                refine_by_scene=True,
            )
            outcome = run_qa_loop("scenario", sid, draft, routed[-1], deps, versions, max_rounds)
            outcome.routed[:0] = routed[:-1]  # 뼈대·앞 장면 응답도 출처에 남긴다
            qa_runs += outcome.runs
            summary.scenarios[mode] = outcome.qa_status
            if outcome.qa_status != "passed":
                summary.selected_rounds[mode] = outcome.best_iteration
            try:
                final = AuthorDraft.model_validate(outcome.draft)
                app, anchors = export_scenario(final, ref.id, mode, outcome.qa_status)
            except Exception as e:
                summary.errors.append(f"{mode} 시나리오가 스키마를 통과하지 못함: {type(e).__name__}")
                write_json(out / "scenarios" / f"{mode}.invalid.json", outcome.draft)
            else:
                write_json(out / "scenarios" / f"{mode}.json", app)
                write_json(out / "scenarios" / f"{mode}.anchors.json", anchors)
                write_json(out / "scenarios" / f"{mode}.evidence.json", scenario_evidence(final))
            provenance.append(make_provenance("scenario", sid, outcome, now()))
    finally:
        summary.calls = sum(1 for c in router.log if not c.cached)
        summary.cached_calls = sum(1 for c in router.log if c.cached)
        write_json(out / "qa_runs.json", [r.model_dump() for r in qa_runs])
        write_json(out / "provenance.json", [p.model_dump() for p in provenance])
        write_json(out / "run.json", {**summary.__dict__, "call_log": [c.__dict__ for c in router.log]})
    return summary
