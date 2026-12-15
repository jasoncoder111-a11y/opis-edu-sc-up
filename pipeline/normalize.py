"""결정적 정규화 (AI 호출 없음). 규칙 검사 전에 초안을 다듬어 AI 개선 회차를 아낀다.

- strip_unknown: 스키마에 없는 키를 지우고 기록한다 (예: metadata.total_leakage_kg → "Extra inputs" 실패 방지).
- normalize_structure: + 원천 목록(index.csv) 값으로 메타 고정 필드 복원, 인용 보정(grounding.repair_citations).
- normalize_scenario: + 교훈 3개 초과분 자르기(각 교훈은 독립 항목이라 앞의 3개만 남겨도 다른 필드가 깨지지 않는다), 인용 보정,
  근거 발췌(evidence)를 원문 구간으로 맞추기(조금 바뀐 발췌만), 미래 값이 든 visibleInfo 항목 빼기, 미래 값·원문에 없는 수치가 든 narrative·missedCues 문장 빼기(깨끗한 것이 남을 때만).
- schema_brief: pydantic 스키마를 프롬프트용 한 줄 요약으로 (허용 키·개수·범위).
"""
from __future__ import annotations

import copy
import types
from typing import Any, Union, get_args, get_origin

from pydantic import BaseModel

from .grounding import PageIndex, evidence_found, prune_citations, repair_citations, snap_quote
from .qa.rules import future_tokens, source_index
from .schemas import TIME_LABEL, AuthorDraft, StructuredEvent
from .textutil import quantities_in, sentences, times_in

MAX_LESSONS = 3
MAX_EVIDENCE = 3  # schemas.DraftChoice.evidence의 max_length


def _unwrap(tp: Any) -> tuple[str | None, type[BaseModel] | None]:
    origin = get_origin(tp)
    if origin in (Union, types.UnionType):
        args = [a for a in get_args(tp) if a is not type(None)]
        return _unwrap(args[0]) if len(args) == 1 else (None, None)
    if origin is list:
        kind, model = _unwrap(get_args(tp)[0])
        return ("list", model) if kind == "model" else (None, None)
    if isinstance(tp, type) and issubclass(tp, BaseModel):
        return ("model", tp)
    return (None, None)


def strip_unknown(model: type[BaseModel], data: Any, path: str = "", dropped: list[str] | None = None) -> list[str]:
    """data(dict)를 제자리에서 고쳐 model에 없는 키를 지운다. 지운 경로 목록을 돌려준다."""
    dropped = [] if dropped is None else dropped
    if not isinstance(data, dict):
        return dropped
    fields: dict[str, Any] = {}
    for name, f in model.model_fields.items():
        fields[name] = f
        if f.alias:
            fields[f.alias] = f
    for key in list(data):
        where = f"{path}.{key}" if path else key
        f = fields.get(key)
        if f is None:
            del data[key]
            dropped.append(where)
            continue
        kind, sub = _unwrap(f.annotation)
        if kind == "model" and sub is not None:
            strip_unknown(sub, data[key], where, dropped)
        elif kind == "list" and sub is not None and isinstance(data[key], list):
            for i, item in enumerate(data[key]):
                strip_unknown(sub, item, f"{where}[{i}]", dropped)
    return dropped


def _g(d: dict[str, Any], *keys: str) -> str:
    return " ".join(str(d.get(k) or "") for k in keys)


def _repair_items(items: Any, label: str, claim_keys: tuple[str, ...], index: PageIndex) -> list[str]:
    notes: list[str] = []
    if not isinstance(items, list):
        return notes
    for i, it in enumerate(items):
        if isinstance(it, dict) and isinstance(it.get("citations"), list):
            where = f"{label}[{it['seq']}]" if label == "timeline" and "seq" in it else f"{label}[{i}]"
            notes += repair_citations(where, _g(it, *claim_keys), it["citations"], index)
    return notes


def normalize_structure(draft: dict[str, Any], fixed_metadata: dict[str, Any], index: PageIndex) -> tuple[dict[str, Any], list[str]]:
    d = copy.deepcopy(draft)
    notes = [f"스키마에 없는 키 삭제: {p}" for p in strip_unknown(StructuredEvent, d)]
    meta = d.get("metadata")
    if isinstance(meta, dict):
        for k, v in fixed_metadata.items():
            if k in meta and meta[k] != v:
                notes.append(f"metadata.{k}: 원천 목록 값으로 복원")
            meta[k] = v
    notes += _repair_items(d.get("timeline"), "timeline", ("time_label", "description"), index)
    notes += _repair_items(d.get("causes"), "causes", ("description",), index)
    notes += _repair_items(d.get("actions"), "actions", ("description", "due_text"), index)
    notes += _repair_items(d.get("lessons"), "lessons", ("text",), index)
    return d, notes


def _snap_evidence(where: str, choice: dict[str, Any], index: PageIndex) -> list[str]:
    ev, cites = choice.get("evidence"), choice.get("citations")
    if not isinstance(ev, list) or not isinstance(cites, list):
        return []
    notes: list[str] = []
    for i, q in enumerate(ev):
        if not isinstance(q, str):
            continue
        refs = [(c.get("document"), c.get("page")) for c in cites if isinstance(c, dict) and isinstance(c.get("page"), int)]
        if evidence_found(q, refs, index):  # type: ignore[arg-type]
            continue
        hit = snap_quote(q, refs, index) or snap_quote(q, index.refs, index)  # type: ignore[arg-type]
        if hit is None:
            continue
        span, ref, ratio = hit
        ev[i] = span
        msg = f"{where}: evidence[{i}]를 원문 구간으로 맞춤 ({ref[0]} {ref[1]}쪽, 일치 {ratio:.0%})"
        if ref not in refs:
            cites.append({"document": ref[0], "page": ref[1]})
            msg += ", 그 쪽 인용 추가"
        notes.append(msg)
    return notes


def _drop_leaky_visible_info(scene: dict[str, Any], timeline: list[dict[str, Any]]) -> list[str]:
    k, info = scene.get("asOfSeq", scene.get("as_of_seq")), scene.get("visibleInfo", scene.get("visible_info"))
    if not isinstance(k, int) or not isinstance(info, list) or not any(int(t["seq"]) == k for t in timeline):
        return []
    fut_t, fut_q = future_tokens(timeline, k)
    leaky = [v for v in info if isinstance(v, str) and (times_in(v) & fut_t or quantities_in(v) & fut_q)]
    if not leaky or len(leaky) == len(info):
        return []
    clean = [v for v in info if v not in leaky]
    scene["visibleInfo" if "visibleInfo" in scene else "visible_info"] = clean
    return [f"{scene.get('id', '?')}: 이후 값이 든 visibleInfo {len(leaky)}개 삭제 (깨끗한 {len(clean)}개 유지)"]


def _drop_leaky_sentences(scene: dict[str, Any], timeline: list[dict[str, Any]], src: str) -> list[str]:
    """장면 narrative와 선택지 missedCues에서 믿을 수 없는 문장만 뺀다 (깨끗한 문장이 남을 때만).

    - 장면 시점 뒤에야 알려지는 시각·수치 (사후편향)
    - 원문에 없는 수치 (모델이 시각 차이를 계산해 넣은 '44분' 같은 값)
    선택 후 공개되는 글(outcomeText·whyPlausible·correctAction)은 이후 값을 써도 되므로 원문에 없는 수치만 본다.
    선택지 label처럼 지우면 뜻이 사라지는 곳과, 문장이 하나뿐인 곳은 손대지 않고 규칙 검사·개선에 맡긴다."""
    k = scene.get("asOfSeq", scene.get("as_of_seq"))
    if not isinstance(k, int) or not any(int(t["seq"]) == k for t in timeline):
        return []
    fut_t, fut_q = future_tokens(timeline, k)
    sid = scene.get("id", "?")
    notes: list[str] = []
    targets: list[tuple[dict[str, Any], tuple[str, str], str]] = [(scene, ("narrative", "narrative"), "narrative")]
    for c in scene.get("choices") or []:
        if isinstance(c, dict):
            targets.append((c, ("missedCues", "missed_cues"), f"{c.get('id', '?')} missedCues"))
    after = len(targets)  # 여기부터는 선택 후 공개되는 글
    for c in scene.get("choices") or []:
        if isinstance(c, dict):
            for names in (("outcomeText", "outcome_text"), ("whyPlausible", "why_plausible"), ("correctAction", "correct_action")):
                targets.append((c, names, f"{c.get('id', '?')} {names[0]}"))
    for n, (holder, (alias, field), where) in enumerate(targets):
        key = alias if alias in holder else field
        text = holder.get(key)
        if not isinstance(text, str):
            continue
        parts = sentences(text)
        clean = [x for x in parts if not ((n < after and (times_in(x) & fut_t or quantities_in(x) & fut_q))
                                          or any(q not in src for q in quantities_in(x)))]
        if len(clean) == len(parts) or not clean:
            continue
        holder[key] = " ".join(clean)
        notes.append(f"{sid} {where}: 이후 값·원문에 없는 수치가 든 문장 {len(parts) - len(clean)}개 삭제"
                     f" (깨끗한 {len(clean)}개 유지)")
    return notes


def _lift_stray_scenes(d: dict[str, Any]) -> list[str]:
    """모델이 장면을 scenes 배열 밖 최상위 키("s16": {...})로 쓴 경우 scenes로 옮긴다."""
    if not isinstance(d.get("scenes"), list):
        return []
    notes = []
    known = {s.get("id") for s in d["scenes"] if isinstance(s, dict)}
    for key in [k for k, v in d.items() if isinstance(v, dict) and "choices" in v and "narrative" in v]:
        scene = d.pop(key)
        scene.setdefault("id", key)
        if scene["id"] not in known:
            d["scenes"].append(scene)
            known.add(scene["id"])
            notes.append(f"최상위 키 '{key}'의 장면을 scenes로 옮김")
    return notes


def normalize_scenario(draft: dict[str, Any], index: PageIndex,
                       timeline: list[dict[str, Any]] | None = None) -> tuple[dict[str, Any], list[str]]:
    d = copy.deepcopy(draft)
    notes = _lift_stray_scenes(d)
    notes += [f"스키마에 없는 키 삭제: {p}" for p in strip_unknown(AuthorDraft, d)]
    lessons = d.get("lessons")
    if isinstance(lessons, list) and len(lessons) > MAX_LESSONS:
        notes.append(f"lessons {len(lessons)}개 → 앞의 {MAX_LESSONS}개만 남김")
        d["lessons"] = lessons[:MAX_LESSONS]
    scenes = [x for x in d.get("scenes") or [] if isinstance(x, dict)]
    if [x.get("seq") for x in scenes] != list(range(1, len(scenes) + 1)):
        for i, x in enumerate(scenes):
            x["seq"] = i + 1
        notes.append("장면 seq를 순서대로 1부터 다시 매김")
    for scene in scenes:
        sid = scene.get("id", "?")
        if timeline:
            notes += _drop_leaky_visible_info(scene, timeline)
            notes += _drop_leaky_sentences(scene, timeline, source_index(index.parsed))
        for c in scene.get("choices") or []:
            if isinstance(c, dict) and isinstance(c.get("citations"), list):
                claim = _g(c, "outcomeText", "outcome_text", "whyPlausible", "why_plausible", "missedCues",
                           "missed_cues", "correctAction", "correct_action")
                where = f"{sid}/{c.get('id', '?')}"
                if isinstance(c.get("evidence"), list) and len(c["evidence"]) > MAX_EVIDENCE:
                    notes.append(f"{where}: evidence {len(c['evidence'])}개 → 앞의 {MAX_EVIDENCE}개만 남김")
                    c["evidence"] = c["evidence"][:MAX_EVIDENCE]
                notes += repair_citations(where, claim, c["citations"], index, acronyms=False)
                notes += _snap_evidence(where, c, index)
                ev = c.get("evidence")
                notes += prune_citations(where, claim, c["citations"], ev if isinstance(ev, list) else [], index)
    return d, notes


# ---------- 프롬프트용 스키마 요약 ----------

_TIME_PATTERN_HINT = {r"^\d{4}-\d{2}-\d{2}$": "YYYY-MM-DD", TIME_LABEL: "HH:MM[:SS] 또는 HH:MM[:SS]~HH:MM[:SS]"}


def _type(v: dict[str, Any], queue: list[str]) -> str:
    if "$ref" in v:
        name = v["$ref"].split("/")[-1]
        queue.append(name)
        return name
    if "anyOf" in v:
        opts = [_type(o, queue) for o in v["anyOf"]]
        return " | ".join(dict.fromkeys(opts))
    if "enum" in v:
        return " | ".join(f'"{e}"' for e in v["enum"])
    if "const" in v:
        return f'"{v["const"]}"'
    t = v.get("type")
    if t == "array":
        inner = _type(v.get("items", {}), queue)
        lo, hi = v.get("minItems"), v.get("maxItems")
        cnt = f" {lo}~{hi}개" if lo is not None and hi is not None else (f" {lo}개 이상" if lo else (f" 최대 {hi}개" if hi else ""))
        return f"[{inner}]{cnt}"
    if t == "integer":
        lo, hi = v.get("minimum"), v.get("maximum")
        return f"정수 {lo}~{hi}" if lo is not None and hi is not None else (f"정수(≥{lo})" if lo is not None else "정수")
    if t == "string":
        if "pattern" in v:
            return f"문자열({_TIME_PATTERN_HINT.get(v['pattern'], v['pattern'])})"
        return "문자열"
    if t == "boolean":
        return "true|false"
    if t == "null":
        return "null"
    return str(t or "값")


def schema_brief(model: type[BaseModel], by_alias: bool = True, exclude: tuple[str, ...] = ()) -> str:
    """'Model {키: 형식, 선택키?: 형식} ...' 형태. 여기 없는 키는 쓰면 안 된다."""
    js = model.model_json_schema(by_alias=by_alias)
    defs = js.get("$defs", {})
    lines: list[str] = []
    seen: set[str] = set()

    def render(name: str, sch: dict[str, Any], skip: tuple[str, ...] = ()) -> None:
        queue: list[str] = []
        req = set(sch.get("required", []))
        parts = [f"{k}{'' if k in req else '?'}: {_type(v, queue)}" for k, v in sch.get("properties", {}).items() if k not in skip]
        lines.append(f"{name} {{{', '.join(parts)}}}")
        for q in queue:
            if q not in seen and q in defs:
                seen.add(q)
                render(q, defs[q])

    seen.add(model.__name__)
    render(model.__name__, js, exclude)
    return "\n".join(lines) + "\n(?는 생략 가능. 여기에 없는 키는 쓰지 않는다)"
