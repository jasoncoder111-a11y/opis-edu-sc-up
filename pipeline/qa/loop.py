"""T2.11 AI 검수루프 (04_TRD 6-1).

    generate ─▶ 규칙 검사 ─(실패)─▶ refine (LLM 평가 생략)
                    │(통과)
                    ▼
                 evaluate(생성과 다른 모델) ─(미달)─▶ refine
                    │(통과선 이상)
                    ▼
                 qa_status=passed  (사람 검수 대기)
    최대 max_rounds회 평가, 그래도 미달이면 needs_attention.

수렴을 돕는 장치 (AI 호출 없음):
- 회차마다 규칙 검사 전에 결정적 정규화(normalize: 스키마 밖 키 삭제, 인용 보정 등)
- 개선 결과에서 빠진 최상위 키는 이전 초안 값으로 채운다 (부분 응답 대비)
- 지적받은 장면 id를 개선 입력에 must_fix_scenes로 넘기고, 패치에 빠지면 기록한다 (같은 문제 반복 방지)
- 시나리오는 장면별로 개선한다 (refine_by_scene): 지적받은 장면마다 그 장면과 그 장면의 지적만 주고 고치게 한다.
  장면에 속하지 않는 규칙 문제(장면 수 부족 등)가 있을 때만 시나리오 전체를 한 번에 고친다
- 개선 응답에 지적한 규칙 문제가 그대로면 그 내용을 붙여 다시 요청한다 (AI 호출은 늘지만 회차를 아낀다)
- 경고(warnings)는 평가를 막지 않고 평가자·개선 입력에 함께 넣는다
- 끝내 미달이면 마지막이 아니라 **가장 나았던 회차의 초안**을 돌려준다 (개선이 다른 문제를 만든 경우 대비)

의존성은 함수 인자로 주입한다 (runQaLoop(deps) 패턴, 04_TRD 14.2 DIP).
"""
from __future__ import annotations

import json
import re
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from ..ai.router import AllProfilesFailed, Routed, Router
from ..config import RUBRICS_FILE
from ..prompt_loader import build_request
from ..schemas import Evaluation, QaRun

# 개선 응답에 지적한 문제가 그대로일 때 다시 묻는 횟수 (넘으면 마지막 응답을 받아들인다)
REFINE_RETRIES = 2

Rules = Callable[[dict[str, Any]], list[str]]
Normalize = Callable[[dict[str, Any]], tuple[dict[str, Any], list[str]]]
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
    normalize: Normalize | None = None  # 규칙 검사 전 결정적 정규화
    warnings: Rules | None = None  # 평가를 막지 않는 경고
    extra_for: Callable[[dict[str, Any]], dict[str, Any]] | None = None  # 초안별 추가 입력(장면 시점 제한 등)
    eval_context_keys: tuple[str, ...] = ("job_mode", "job_mode_guide")
    refine_sources_for: SourcesFor | None = None  # 개선 입력 원문 (없으면 sources_for)
    refine_by_scene: bool = False  # 시나리오: 지적받은 장면마다 따로 개선 (refine_scene·refine_summary 프롬프트)


@dataclass
class QaOutcome:
    draft: dict[str, Any]
    qa_status: str
    iterations: int
    runs: list[QaRun]
    scores: dict[str, int] | None
    routed: list[Routed]  # 이 항목에 쓰인 모든 생성·개선 응답
    prompt_versions: dict[str, str]
    best_iteration: int = 1


def _extra(deps: QaDeps, draft: dict[str, Any]) -> dict[str, Any]:
    return deps.extra_for(draft) if deps.extra_for else {}


def _evaluate(deps: QaDeps, rubric: dict[str, Any], draft: dict[str, Any], generator_model: str,
              warnings: list[str], auto_added: list[str] | None = None) -> tuple[Evaluation, Routed, dict[str, str]]:
    payload = {
        "kind": deps.kind,
        "rubric": rubric,
        "draft": draft,
        "sources": deps.sources_for(draft),
        "auto_check_warnings": warnings,
        **({"auto_added_citations": auto_added} if auto_added else {}),
        **{k: v for k, v in deps.context.items() if k in deps.eval_context_keys},
        **_extra(deps, draft),
    }
    req, versions = build_request("evaluate", payload)
    ev, routed = deps.router.generate_json(
        "evaluate", req, exclude_models=[generator_model], validate=Evaluation.model_validate
    )
    return ev, routed, versions


_TOP_FIELDS = re.compile(r"causeChain|cause_chain|lessons|summary|title|difficulty")
_SCENE_PATH = re.compile(r"scenes\.(\d+)\.")
_SUMMARY_KEYS = ("title", "summary", "difficulty", "causeChain", "lessons")


def split_feedback(lines: list[str], scene_ids: list[str], anywhere: bool = False
                   ) -> tuple[dict[str, list[str]], list[str], list[str]]:
    """지적을 (장면별, 최상위 필드, 그 밖)으로 나눈다.

    장면은 줄 머리의 장면 id("s2 …", "s2/s2a …", "s2: …")나 스키마 경로("scenes.1.")로 찾는다.
    anywhere=True(평가자 지적)면 줄 어디든 나온 id("s3c·s4c: …")도 그 장면 것으로 본다."""
    by_scene: dict[str, list[str]] = {i: [] for i in scene_ids}
    top: list[str] = []
    general: list[str] = []
    for line in lines:
        hit = [i for i in scene_ids
               if re.search(rf"(?<![A-Za-z0-9]){re.escape(i)}(?![0-9])", line if anywhere else line[: len(i) + 1])]
        for m in _SCENE_PATH.finditer(line):
            n = int(m.group(1))
            if n < len(scene_ids) and scene_ids[n] not in hit:
                hit.append(scene_ids[n])
        for i in hit:
            by_scene[i].append(line)
        if not hit:
            (top if _TOP_FIELDS.search(line) else general).append(line)
    return by_scene, top, general


def _scene_from(data: Any) -> dict[str, Any] | None:
    """장면 개선 응답에서 장면을 꺼낸다 ({"scene": {…}} · 장면 객체 그대로 · {"scenes": [{…}]})."""
    if not isinstance(data, dict):
        return None
    if isinstance(data.get("scene"), dict):
        return data["scene"]
    if isinstance(data.get("scenes"), list) and data["scenes"] and isinstance(data["scenes"][0], dict):
        return data["scenes"][0]
    return data if "choices" in data or "narrative" in data else None


def _with_scene(draft: dict[str, Any], sid: str, scene: dict[str, Any]) -> dict[str, Any]:
    return {**draft, "scenes": [scene if isinstance(s, dict) and s.get("id") == sid else s for s in draft["scenes"]]}


def _refine_by_scene(deps: QaDeps, draft: dict[str, Any], problems: list[str], warnings: list[str],
                     evaluation: Evaluation | None) -> tuple[dict[str, Any], list[Routed], dict[str, str], list[str]] | None:
    """장면별 개선: 지적받은 장면마다 그 장면과 그 장면의 지적만 주고 고치게 한다.

    시나리오 전체를 한 번에 고치게 하면 지적 12~13건 중 일부만 반영되고 지적받은 장면이 응답에서 빠지기도 했다.
    장면에 속하지 않는 규칙 문제(장면 수 부족 등)가 있으면 None → 전체 개선으로 처리한다."""
    scenes = [s for s in draft.get("scenes") or [] if isinstance(s, dict) and isinstance(s.get("id"), str)]
    ids = [s["id"] for s in scenes]
    if not ids or len(scenes) != len(draft.get("scenes") or []) or len(set(ids)) != len(ids):
        return None
    p_scene, p_top, p_other = split_feedback(problems, ids)
    if p_other:
        return None
    w_scene, _, _ = split_feedback(warnings, ids)
    issues = list(evaluation.issues) if evaluation else []
    i_scene, i_top, i_general = split_feedback(issues, ids, anywhere=True)
    flagged = [i for i in ids if p_scene[i] or i_scene[i]]
    if not flagged and not p_top and not i_top:
        flagged = ids  # 장면을 짚지 않은 지적(문체 전체 등)만 있으면 모든 장면을 본다

    current = draft
    routed: list[Routed] = []
    versions: dict[str, str] = {}
    notes: list[str] = []
    sources_for = deps.refine_sources_for or deps.sources_for
    for sid in flagged:
        scene = next(s for s in current["scenes"] if s.get("id") == sid)
        mine = p_scene[sid]
        k = scene.get("asOfSeq", scene.get("as_of_seq"))
        payload = {
            "scene": scene,
            "rule_problems": mine,
            "warnings": w_scene[sid],
            "issues": i_scene[sid],
            "general_issues": i_general,
            "feedback": evaluation.feedback if evaluation else None,
            "other_scenes": [{"id": s.get("id"), "asOfSeq": s.get("asOfSeq"), "question": s.get("question"),
                              "best": next((c.get("label") for c in s.get("choices") or []
                                            if isinstance(c, dict) and c.get("isBest") is True), None)}
                             for s in current["scenes"] if s.get("id") != sid],
            "sources": sources_for({"scenes": [scene]}),
            **deps.context,
            **_extra(deps, {"scenes": [scene]}),
        }
        req, v = build_request("refine_scene", payload)
        versions.update(v)
        tries = {"n": 0}

        def fixed(data: Any, sid: str = sid, scene: dict[str, Any] = scene, mine: list[str] = mine,
                  base: dict[str, Any] = current, tries: dict[str, int] = tries) -> Any:
            """장면이 없는 응답과, 고치라고 한 규칙 문제가 그대로인 응답은 다시 요청한다 (REFINE_RETRIES번까지)."""
            tries["n"] += 1
            new = _scene_from(data)
            if new is None:
                raise ValueError('고친 장면이 없습니다. {"scene": {…}} 형식으로 장면 전체를 출력하세요.')
            if not mine or tries["n"] > REFINE_RETRIES:
                return data
            merged = _with_scene(base, sid, {**scene, **new, "id": sid})
            if deps.normalize:
                merged, _ = deps.normalize(merged)
            still = [p for p in deps.rules(merged) if p in mine]
            if still:
                raise ValueError("고쳐 달라고 한 문제가 그대로 남아 있습니다: " + " / ".join(still[:5]))
            return data

        try:
            data, r = deps.router.generate_json("generate", req, validate=fixed)
        except AllProfilesFailed:
            notes.append(f"장면 {sid} 개선 실패 (이전 초안 값 유지)")
            continue
        routed.append(r)
        new = {**scene, **(_scene_from(data) or {}), "id": sid}
        if isinstance(new.get("choices"), list):  # 선택지 id는 작성 때처럼 장면 id로 다시 매긴다
            new["choices"] = [{**c, "id": f"{sid}{'abcd'[j]}"} if isinstance(c, dict) and j < 4 else c
                              for j, c in enumerate(new["choices"])]
        current = _with_scene(current, sid, new)

    top = p_top + i_top
    if top:
        payload = {
            "summary_fields": {k: current.get(k) for k in _SUMMARY_KEYS},
            "problems": top,
            "feedback": evaluation.feedback if evaluation else None,
            "sources": sources_for(current),
            **{k: v for k, v in deps.context.items() if k in ("job_mode", "job_mode_guide", "structured")},
        }
        req, v = build_request("refine_summary", payload)
        versions.update(v)
        try:
            data, r = deps.router.generate_json("generate", req)
            routed.append(r)
            current = {**current, **{k: data[k] for k in _SUMMARY_KEYS if k in data}}
        except AllProfilesFailed:
            notes.append("제목·요약·원인 사슬·교훈 개선 실패 (이전 초안 값 유지)")
    if not routed:
        raise AllProfilesFailed("generate", notes or ["개선할 장면이 없습니다"])
    return current, routed, versions, notes


def _refine(deps: QaDeps, draft: dict[str, Any], problems: list[str], warnings: list[str],
            evaluation: Evaluation | None, must_fix: list[str] | None = None) -> tuple[dict[str, Any], Routed, dict[str, str]]:
    payload = {
        "draft": draft,
        "rule_problems": problems,
        **({"must_fix_scenes": must_fix} if must_fix else {}),
        "warnings": warnings,
        "evaluation": evaluation.model_dump() if evaluation else None,
        "sources": (deps.refine_sources_for or deps.sources_for)(draft),
        **deps.context,
        **_extra(deps, draft),
    }
    req, versions = build_request(f"refine_{deps.kind}", payload)

    tries = {"n": 0}

    def unresolved(data: Any) -> Any:
        """고치라고 한 규칙 문제가 그대로면 ValueError → 라우터가 그 내용을 붙여 다시 요청한다.

        패치 병합(carry_over)과 정규화까지 적용해 본 결과로 판단한다. 새로 생긴 문제는 막지 않고
        (부분 개선도 받아들인다), REFINE_RETRIES번 다시 물어도 그대로면 마지막 응답을 받아들인다
        (회차를 통째로 잃지 않게)."""
        tries["n"] += 1
        if not problems or not isinstance(data, dict) or tries["n"] > REFINE_RETRIES:
            return data
        merged, _ = carry_over(data, draft)
        if deps.normalize:
            merged, _ = deps.normalize(merged)
        still = [p for p in deps.rules(merged) if p in problems]
        if still:
            raise ValueError("고쳐 달라고 한 문제가 그대로 남아 있습니다: " + " / ".join(still[:5]))
        return data

    new, routed = deps.router.generate_json("generate", req, validate=unresolved)
    return new, routed, versions


def problem_scenes(draft: dict[str, Any], problems: list[str]) -> list[str]:
    """규칙 문제에 등장한 장면 id. refine이 패치에 반드시 넣어야 할 장면이다 (빠지면 같은 문제가 되살아난다)."""
    ids = [s["id"] for s in draft.get("scenes") or [] if isinstance(s, dict) and isinstance(s.get("id"), str)]
    return [i for i in ids if any(p.startswith((f"{i} ", f"{i}/", f"{i}:")) for p in problems)]


SCENE_KEYS = ("id", "seq", "asOfSeq", "clockLabel", "narrative", "visibleInfo", "question", "choices")


def as_patch(new: dict[str, Any], old: dict[str, Any]) -> dict[str, Any]:
    """개선 응답이 장면 하나를 최상위 객체로 돌려준 경우({"id": "s3", "narrative": …, "choices": […]})
    {"scenes": [그 장면]} 패치로 감싼다. 그대로 두면 정규화가 스키마 밖 키로 보고 전부 지워 고친 내용이 사라진다."""
    if not isinstance(old.get("scenes"), list) or "narrative" not in new or "choices" not in new:
        return new
    if "scenes" not in new:
        return {"scenes": [new]}
    # 장면 필드와 scenes가 함께 온 응답 (run 49199954589): 최상위 장면을 scenes로 옮긴다 (같은 id가 있으면 scenes 쪽 유지)
    scene = {k: new[k] for k in SCENE_KEYS if k in new}
    rest = {k: v for k, v in new.items() if k not in SCENE_KEYS}
    inside = [s for s in rest["scenes"] if isinstance(s, dict)] if isinstance(rest["scenes"], list) else []
    if scene.get("id") not in {s.get("id") for s in inside}:
        inside.append(scene)
    return {**rest, "scenes": inside}


def carry_over(new: dict[str, Any], old: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    """개선 응답에 빠진 최상위 키와 장면(id 기준)을 이전 초안에서 채운다 (모델이 고친 부분만 돌려주는 경우)."""
    new = as_patch(new, old)
    missing = [k for k in old if k not in new]
    out = {**new, **{k: old[k] for k in missing}}
    notes = [f"개선 응답에 없는 '{k}'는 이전 초안 값 유지" for k in missing]
    new_scenes, old_scenes = new.get("scenes"), old.get("scenes")
    if isinstance(new_scenes, list) and isinstance(old_scenes, list) and new_scenes is not old_scenes:
        new_by_id = {s.get("id"): s for s in new_scenes if isinstance(s, dict)}
        old_by_id = {s.get("id"): s for s in old_scenes if isinstance(s, dict)}
        lost = [i for i in old_by_id if i not in new_by_id]
        lone = set(new) == {"scenes"} and len(new_scenes) == 1  # 장면 하나만 온 응답은 새로 짠 것일 수 없다
        # 장면 id가 하나라도 겹치면 '고친 장면만 보낸 패치'로 보고 id로 합친다. 하나도 안 겹치면 새로 짠 것으로 보고 그대로 둔다.
        if lost and (lone or any(i in old_by_id for i in new_by_id)):
            merged = [new_by_id.get(i, s) for i, s in old_by_id.items()] + [s for i, s in new_by_id.items() if i not in old_by_id]
            merged.sort(key=lambda s: (s.get("asOfSeq", s.get("as_of_seq")) if isinstance(s.get("asOfSeq", s.get("as_of_seq")), int) else 10**6))
            out["scenes"] = merged
            notes.append(f"개선 응답에 없는 장면 {', '.join(map(str, lost))}은(는) 이전 초안 값 유지")
    return out, notes


def _rank(problems: list[str], evaluation: Evaluation | None, rubric: dict[str, Any], warnings: list[str]) -> tuple[int, int, int]:
    """작을수록 나은 초안: (규칙 문제 수, 통과선 부족분 합, 경고 수). 평가 못 한 초안은 부족분을 크게 본다."""
    if problems or evaluation is None:
        return (len(problems) or 1, 999, len(warnings))
    deficit = sum(max(0, int(spec["min"]) - (evaluation.scores.get(k) if isinstance(evaluation.scores.get(k), int) else 0))
                  for k, spec in rubric.items())
    return (0, deficit, len(warnings))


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
    pending_notes: list[str] = []
    auto_added: list[str] = []
    best: tuple[tuple[int, int, int], int, dict[str, Any], dict[str, int] | None] | None = None
    for rnd in range(1, max_rounds + 1):
        notes = pending_notes
        pending_notes = []
        if deps.normalize:
            current, more = deps.normalize(current)
            notes = notes + more
        # 자동 보정이 덧붙인 인용(수치·시각이 적힌 쪽)은 평가자에게 알린다: 발췌가 없다는 이유로 감점됐다
        auto_added += [n for n in notes if "인용 추가" in n and n not in auto_added]
        problems = deps.rules(current)
        warnings = deps.warnings(current) if deps.warnings else []
        evaluation: Evaluation | None = None
        ev_routed: Routed | None = None
        passed = False
        if not problems:
            try:
                evaluation, ev_routed, v = _evaluate(deps, rubric, current, gen.model, warnings, auto_added)
                versions.update(v)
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
            warnings=warnings,
            normalized=notes,
            scores=evaluation.scores if evaluation else None,
            feedback=(evaluation.feedback + ("\n" + "\n".join(evaluation.issues) if evaluation.issues else "")) if evaluation else None,
            passed=passed,
            created_at=deps.now(),
        ))
        if passed:
            return QaOutcome(current, "passed", rnd, runs, evaluation.scores if evaluation else None, routed, versions, rnd)
        rank = _rank(problems, evaluation, rubric, warnings)
        if best is None or rank <= best[0]:  # 같으면 더 다듬은 뒤 회차
            best = (rank, rnd, current, evaluation.scores if evaluation else None)
        if rnd == max_rounds or any(p.startswith("평가 불가") for p in problems):
            break
        must_fix = problem_scenes(current, problems)
        try:
            by_scene = _refine_by_scene(deps, current, problems, warnings, evaluation) if deps.refine_by_scene else None
            if by_scene is not None:
                current, gens, v, pending_notes = by_scene
                gen = gens[-1]
                versions.update(v)
                routed += gens
                continue
            new, gen, v = _refine(deps, current, problems, warnings, evaluation, must_fix)
        except AllProfilesFailed:
            break
        new = as_patch(new, current)
        current, pending_notes = carry_over(new, current)
        patched = {s["id"] for s in new.get("scenes") or [] if isinstance(s, dict) and isinstance(s.get("id"), str)}
        lost = [i for i in must_fix if i not in patched]
        if lost:
            pending_notes.append(f"지적된 장면 {', '.join(lost)}이(가) 개선 응답에 없습니다 (같은 문제가 그대로 남습니다)")
        versions.update(v)
        routed.append(gen)
    assert best is not None
    _, best_rnd, best_draft, best_scores = best
    return QaOutcome(best_draft, "needs_attention", len(runs), runs, best_scores, routed, versions, best_rnd)
