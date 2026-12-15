"""직접 작성한 콘텐츠(content/authored/<사건>/)를 검사해 `pipeline.load`가 읽는 출력 폴더로 만든다.

무료 모델 생성(run.py) 대신 Claude(Claude Code)가 보고서 PDF를 읽고 직접 쓴 구조화·시나리오 JSON을 쓰는 경로다
(12-15 KO 결정). AI 작성물이므로 **검수 대기 초안**으로만 적재되고 게시는 사람이 한다 (CLAUDE.md).

사용: python -m pipeline.authored <사건ID> [--out pipeline/out] [--strict] [--second-opinion fake|openrouter]

입력 (content/authored/<사건ID>/):
  structured.json         StructuredEvent (snake_case, status·qa 필드는 이 CLI가 채운다)
  scenarios/<mode>.json   AuthorDraft (camelCase, 장면 asOfSeq·선택지 evidence 포함)
  author.json (선택)      {"model": "..."} 작성 모델 표기. 없으면 DEFAULT_MODEL

검사: run.py와 같은 규칙(qa/rules.py check_structure·check_scenario)과 경고(structure_warnings·scenario_warnings).
  규칙 문제가 하나라도 있으면 아무것도 쓰지 않고 종료 코드 1. --strict면 경고도 실패로 본다.
  입력은 고치지 않는다 (run.py의 정규화·인용 보정을 하지 않는다: 작성자가 쓴 그대로 검사·적재).
출력 (pipeline/out/<사건ID>/): run.py와 같은 파일 모양 → `python -m pipeline.load`가 그대로 읽는다.
  qa_status = passed (규칙 통과, 평가 모델 없음) → load가 status='review'(사람 검수 대기)로 적재.
  --second-opinion이면 기존 평가 프롬프트·루브릭으로 다른 모델이 채점하고, 통과선 미달이면 needs_attention.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .author import JOB_MODE_GUIDE, export_scenario, scenario_evidence, scenario_id
from .config import DEFAULT_OUT_DIR, JOB_MODES, REPO_ROOT, EventRef, load_event
from .grounding import PageIndex
from .parse import parse_event
from .provenance import collect_citations
from .qa.loop import QaDeps, _evaluate, failed_criteria, load_rubric, utc_now
from .qa.rules import check_scenario, check_structure, scenario_warnings, structure_warnings
from .run import _scenario_extra, _sources_for, fixed_metadata, timeline_brief, write_json
from .schemas import AuthorDraft, Evaluation, ParsedEvent, Provenance, QaRun, SourceRef

AUTHORED_DIR = REPO_ROOT / "content" / "authored"
DEFAULT_MODEL = "anthropic/claude-opus-5-5 (Claude Code)"
PROFILE = "authored"
STRUCTURE_TARGET = "event_structure"
SCENARIO_TARGET = "scenario"


@dataclass
class Item:
    """검사한 생성물 하나 (구조화 1건 또는 직무별 시나리오 1건)."""

    target_type: str
    target_id: str
    source_file: Path
    data: dict[str, Any]
    job_mode: str | None = None
    problems: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    evaluation: Evaluation | None = None
    evaluator_profile: str | None = None
    evaluator_model: str | None = None
    eval_failed: list[str] = field(default_factory=list)  # 통과선 미달 항목

    @property
    def qa_status(self) -> str:
        return "needs_attention" if self.eval_failed else "passed"


def _read(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def author_model(src: Path) -> str:
    meta = src / "author.json"
    return str(_read(meta).get("model") or DEFAULT_MODEL) if meta.exists() else DEFAULT_MODEL


def metadata_problems(structured: dict[str, Any], ref: EventRef) -> list[str]:
    """원천 목록(index.csv) 값과 다른 메타 (run.py는 정규화로 되돌리지만 여기서는 고치지 않고 알린다)."""
    meta = structured.get("metadata") or {}
    return [f"metadata.{k}: index.csv 값 {v!r}와 다릅니다 ({meta.get(k)!r})"
            for k, v in fixed_metadata(ref).items() if meta.get(k) != v]


def check_items(ref: EventRef, src: Path, parsed: ParsedEvent, modes: tuple[str, ...] = JOB_MODES) -> list[Item]:
    """구조화 + 직무별 시나리오를 규칙·경고로 검사한다. 시나리오 파일이 없는 직무는 건너뛴다."""
    index = PageIndex(parsed)
    st_file = src / "structured.json"
    structured = {**_read(st_file), "event_id": ref.id}
    st = Item(STRUCTURE_TARGET, ref.id, st_file, structured)
    st.problems = metadata_problems(structured, ref) + check_structure(structured, parsed)
    st.warnings = structure_warnings(structured, index)
    items = [st]
    timeline = structured.get("timeline") or []
    for mode in modes:
        f = src / "scenarios" / f"{mode}.json"
        if not f.exists():
            continue
        draft = _read(f)
        it = Item(SCENARIO_TARGET, scenario_id(ref.id, mode), f, draft, job_mode=mode)
        it.problems = check_scenario(draft, parsed, timeline)
        it.warnings = scenario_warnings(draft, index)
        items.append(it)
    return items


def second_opinion(items: list[Item], router: Any, parsed: ParsedEvent, model: str) -> None:
    """기존 평가 프롬프트·루브릭으로 다른 모델이 채점한다 (개선 회차 없음, 점수·지적만 기록)."""
    index = PageIndex(parsed)
    timeline = items[0].data.get("timeline") or []
    for it in items:
        kind = "structure" if it.target_type == STRUCTURE_TARGET else "scenario"
        context: dict[str, Any] = {}
        if it.job_mode:
            context = {"job_mode": it.job_mode, "job_mode_guide": JOB_MODE_GUIDE[it.job_mode],
                       "timeline_brief": timeline_brief(timeline)}
            extra = _scenario_extra(timeline)
        else:
            extra = None
        deps = QaDeps(router, kind, rules=lambda d: [], sources_for=_sources_for(index), context=context,
                      extra_for=extra, eval_context_keys=("job_mode", "job_mode_guide", "timeline_brief"))
        rubric = load_rubric(kind)
        ev, routed, _ = _evaluate(deps, rubric, it.data, model, it.warnings)
        it.evaluation, it.evaluator_profile, it.evaluator_model = ev, routed.profile, routed.model
        it.eval_failed = failed_criteria(ev.scores, rubric)


def _rel(path: Path) -> str:
    try:
        return path.resolve().relative_to(REPO_ROOT).as_posix()
    except ValueError:  # 저장소 밖 폴더(--src)
        return path.as_posix()


def _file_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:12]


def qa_run(it: Item, model: str, now: str) -> QaRun:
    ev = it.evaluation
    note = (f"작성: {model} 직접 작성(콘텐츠 원본 {_rel(it.source_file)})"
            " · 규칙 검사 통과 · " + ("평가 모델 채점 포함" if ev else "평가 모델 없음") + " · 사람 검수 전 게시 금지")
    feedback = note
    if ev:
        feedback += "\n" + ev.feedback + "".join("\n" + i for i in [*ev.issues, *it.eval_failed])
    return QaRun(
        target_type=it.target_type, target_id=it.target_id, iteration=1,
        generator_profile=PROFILE, generator_model=model,
        evaluator_profile=it.evaluator_profile, evaluator_model=it.evaluator_model,
        rule_problems=[], warnings=it.warnings, normalized=[],
        scores=ev.scores if ev else None, feedback=feedback,
        passed=not it.eval_failed, created_at=now,
    )


def provenance(it: Item, model: str, now: str) -> Provenance:
    refs = sorted(set(collect_citations(it.data)))
    return Provenance(
        target_type=it.target_type, target_id=it.target_id, model=model, profile=PROFILE, purpose="generate",
        models_used=sorted({model} | ({it.evaluator_model} if it.evaluator_model else set())),
        source_refs=[SourceRef(document=d, page=p) for d, p in refs if d in ("investigation", "grade")],  # type: ignore[arg-type]
        prompt_version={"authored": _file_hash(it.source_file)},
        generated_at=now, qa_iterations=1, qa_scores=it.evaluation.scores if it.evaluation else None,
        qa_status=it.qa_status,  # type: ignore[arg-type]
    )


def write_output(items: list[Item], parsed: ParsedEvent, out: Path, model: str, now: str) -> None:
    """run.py와 같은 출력 파일을 쓴다 (load.read_output이 읽는 모양)."""
    write_json(out / "parsed.json", parsed.model_dump())
    st = items[0]
    write_json(out / "structured.json", {**st.data, "status": "draft", "qa_status": st.qa_status, "qa_iterations": 1})
    for it in items[1:]:
        final = AuthorDraft.model_validate(it.data)
        app, anchors = export_scenario(final, parsed.event_id, str(it.job_mode), it.qa_status)
        write_json(out / "scenarios" / f"{it.job_mode}.json", app)
        write_json(out / "scenarios" / f"{it.job_mode}.anchors.json", anchors)
        write_json(out / "scenarios" / f"{it.job_mode}.evidence.json", scenario_evidence(final))
    write_json(out / "qa_runs.json", [qa_run(it, model, now).model_dump() for it in items])
    write_json(out / "provenance.json", [provenance(it, model, now).model_dump() for it in items])
    write_json(out / "run.json", {
        "event_id": parsed.event_id, "out_dir": str(out), "source": "authored", "author_model": model,
        "structure_status": st.qa_status,
        "scenarios": {str(it.job_mode): it.qa_status for it in items[1:]},
        "calls": 0, "cached_calls": 0, "errors": [], "call_log": [],
    })


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.authored",
                                 description="직접 작성한 콘텐츠를 규칙 검사하고 load용 출력 폴더로 만든다")
    ap.add_argument("event", help="사건 ID (content/authored/<사건ID>/)")
    ap.add_argument("--src", type=Path, default=AUTHORED_DIR, help="작성 콘텐츠 상위 폴더 (기본 content/authored)")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT_DIR, help="출력 상위 폴더 (기본 pipeline/out, gitignore)")
    ap.add_argument("--strict", action="store_true", help="경고도 실패로 본다")
    ap.add_argument("--second-opinion", choices=["fake", "openrouter"],
                    help="기존 평가 모델로 채점 (기본 끔. openrouter는 OPENROUTER_API_KEY 필요, CI에서 쓰지 않는다)")
    args = ap.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]

    try:
        ref = load_event(args.event)
    except KeyError as e:
        print(f"오류: {e}", file=sys.stderr)
        return 2
    src = args.src / ref.id
    if not (src / "structured.json").exists():
        print(f"오류: {src / 'structured.json'}이(가) 없습니다", file=sys.stderr)
        return 2
    parsed = parse_event(ref)
    items = check_items(ref, src, parsed)
    model = author_model(src)

    failed = False
    for it in items:
        label = it.job_mode or "구조화"
        print(f"[{label}] 규칙 문제 {len(it.problems)} · 경고 {len(it.warnings)}")
        for p in it.problems:
            print(f"  문제: {p}")
        for w in it.warnings:
            print(f"  경고: {w}")
        failed |= bool(it.problems) or (args.strict and bool(it.warnings))
    missing = [m for m in JOB_MODES if m not in {it.job_mode for it in items}]
    if missing:
        print(f"주의: 시나리오가 없는 직무 {missing}")
    if failed:
        print("검사 실패: 출력 폴더를 쓰지 않았습니다.", file=sys.stderr)
        return 1

    if args.second_opinion:
        from .ai.profiles import ConfigError, fake_router, openrouter_router
        try:
            router = fake_router() if args.second_opinion == "fake" else openrouter_router(
                args.out / "_state", args.out / ref.id / "_cache" / "calls.jsonl")
        except ConfigError as e:
            print(f"설정 오류: {e}", file=sys.stderr)
            return 2
        second_opinion(items, router, parsed, model)
        for it in items:
            print(f"[{it.job_mode or '구조화'}] 평가 {it.evaluator_model}: {it.evaluation.scores if it.evaluation else None}"
                  + (f" · 미달 {it.eval_failed}" if it.eval_failed else ""))

    out = args.out / ref.id
    write_output(items, parsed, out, model, utc_now())
    print(f"출력: {out} (작성 {model}, 구조화 {items[0].qa_status}, "
          f"시나리오 {', '.join(f'{it.job_mode} {it.qa_status}' for it in items[1:]) or '없음'})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
