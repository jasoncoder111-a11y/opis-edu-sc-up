"""규칙 기반 사전 검사 (04_TRD 6-1, LLM 호출 전·무료). 문제 목록(빈 목록 = 통과)을 돌려준다.

- 스키마, 인용 쪽이 실제 문서에 있는지, 원문 숫자 대조, 금칙어(비난 표현)
- 시나리오: 장면당 선택지 2~4개·최선 1개, 해설 3요소, **장면에 미래 정보 누출 없음**
"""
from __future__ import annotations

import re
from collections.abc import Iterable
from typing import Any

from pydantic import ValidationError

from ..grounding import PageIndex, bigrams, evidence_found, squashed_in, support_warning
from ..schemas import AuthorDraft, ParsedEvent, StructuredEvent
from ..textutil import quantities_in, sentences, squash, time_sort_key, times_in, times_list

# 인용 쪽 내용 일치율(한글 2글자 묶음) 경고 기준. 경고는 평가를 막지 않고 평가자·개선 입력에만 들어간다
SUPPORT_MIN_STRUCTURE = 0.5
SUPPORT_MIN_CHOICE = 0.35
# 문장 하나가 인용 쪽과 이보다 덜 겹치면 경고 (지난 초안에서 이 아래는 모두 지어낸 절차·규정 문장이었다)
SUPPORT_MIN_SENTENCE = 0.30
SENTENCE_MIN_BIGRAMS = 6
# 가정·예상 결과 표현: "~했다면", "~더라면", "~할 수 있습니다/있었어요"
_HYPOTHETICAL = re.compile(r"(았|었|였|했)다면|더라면|수 있(습니다|어요|다|음|었)")  # "~할 수 없다"는 사실 서술이 많아 뺀다
MIN_SCENES, MAX_SCENES = 3, 5

# src/domain/scenario.ts BLAME_WORDS와 같게 유지 + 파이프라인 추가어
BLAME_WORDS = ["틀렸습니다", "실수했", "잘못했", "부주의", "한심", "작업자 실수", "안일"]


def _schema_problems(e: ValidationError, label: str) -> list[str]:
    return [f"{label} 스키마: {'.'.join(str(x) for x in err['loc'])} {err['msg']}" for err in e.errors()[:20]]


def _citation_problems(where: str, citations: Iterable[Any], parsed: ParsedEvent) -> list[str]:
    out = []
    for c in citations:
        page = getattr(c, "page", None)
        doc = parsed.doc(c.document)
        if doc is None:
            out.append(f"{where}: 없는 문서 인용({c.document})")
        elif page is None:
            out.append(f"{where}: 인용에 쪽 번호가 없습니다")
        elif not 1 <= page <= doc.page_count:
            out.append(f"{where}: {c.document} {page}쪽은 없습니다 (총 {doc.page_count}쪽)")
    return out


def source_index(parsed: ParsedEvent) -> str:
    return squash("\n".join(p.text for d in parsed.documents for p in d.pages))


def _number_problems(where: str, text: str, src: str) -> list[str]:
    return [f"{where}: 원문에 없는 수치 '{q}'" for q in sorted(quantities_in(text)) if q not in src]


def _blame_problems(where: str, text: str) -> list[str]:
    return [f"{where}: 비난 표현 '{w}'" for w in BLAME_WORDS if w in text]


def check_structure(draft: dict[str, Any], parsed: ParsedEvent) -> list[str]:
    try:
        st = StructuredEvent.model_validate(draft)
    except ValidationError as e:
        return _schema_problems(e, "structured")
    problems: list[str] = []
    src = source_index(parsed)
    problems += _citation_problems("metadata", st.metadata.citations, parsed)

    seqs = [t.seq for t in st.timeline]
    if seqs != list(range(1, len(seqs) + 1)):
        problems.append("timeline: seq가 1부터 빠짐없이 이어져야 합니다")
    keys = [(t.date, time_sort_key(t.time_label)) for t in st.timeline]
    if keys != sorted(keys):
        problems.append("timeline: 시간순 정렬이 아닙니다")
    if not any(t.is_decision_point for t in st.timeline):
        problems.append("timeline: 의사결정 지점(is_decision_point)이 하나도 없습니다")
    for t in st.timeline:
        where = f"timeline[{t.seq}]"
        problems += _citation_problems(where, t.citations, parsed)
        problems += _number_problems(where, t.description, src)
        if t.time_label:
            start = times_list(t.time_label)[0]  # 범위면 시작 시각, 초까지 적었으면 초까지 원문과 대조
            cited = "".join(parsed.page_text(c.document, c.page) or "" for c in t.citations)
            if start not in times_in(cited):
                problems.append(f"{where}: 시각 {start}이(가) 인용한 쪽 원문에 없습니다")
    for i, c in enumerate(st.causes):
        problems += _citation_problems(f"causes[{i}]", c.citations, parsed)
        problems += _number_problems(f"causes[{i}]", c.description, src)
    if not any(c.level == "direct" for c in st.causes):
        problems.append("causes: 직접 원인(direct)이 없습니다")
    for i, a in enumerate(st.actions):
        problems += _citation_problems(f"actions[{i}]", a.citations, parsed)
    for i, ls in enumerate(st.lessons):
        problems += _citation_problems(f"lessons[{i}]", ls.citations, parsed)
        problems += _blame_problems(f"lessons[{i}]", ls.text)
        problems += _number_problems(f"lessons[{i}]", ls.text, src)
    covered = {m for ls in st.lessons for m in ls.job_modes}
    for mode in ("operator", "maintenance", "other"):
        if mode not in covered:
            problems.append(f"lessons: {mode} 직무 교훈이 없습니다")
    return problems


def _visible_text(scene: Any) -> list[tuple[str, str]]:
    """그 시점 정보만 있어야 하는 글 (사후편향 검사 대상): 선택 전에 보이는 글 + 놓친 단서(missedCues).

    missedCues는 선택 후에 보이지만 '그때 보였던 단서'라 이후 정보가 있으면 안 된다.
    결과(outcomeText)·whyPlausible·correctAction은 선택 후 공개라 제외."""
    parts = [("narrative", scene.narrative), ("question", scene.question)]
    parts += [(f"visibleInfo[{i}]", v) for i, v in enumerate(scene.visible_info)]
    parts += [(f"choice {c.id} label", c.label) for c in scene.choices]
    parts += [(f"choice {c.id} missedCues", c.missed_cues) for c in scene.choices]
    return parts


def _facts(items: Iterable[dict[str, Any]]) -> tuple[set[str], set[str]]:
    ts: set[str] = set()
    qs: set[str] = set()
    for t in items:
        text = f"{t.get('time_label') or ''} {t.get('description', '')}"
        ts |= times_in(text)
        qs |= quantities_in(text)
    return ts, qs


def future_tokens(timeline: list[dict[str, Any]], seq: int) -> tuple[set[str], set[str]]:
    """seq 시점에 아직 알 수 없는 (시각, 수치): seq 뒤 항목에만 나오는 값."""
    known_t, known_q = _facts(t for t in timeline if int(t["seq"]) <= seq)
    fut_t, fut_q = _facts(t for t in timeline if int(t["seq"]) > seq)
    return fut_t - known_t, fut_q - known_q


def scene_limits(timeline: list[dict[str, Any]], seqs: Iterable[int] | None = None) -> dict[str, dict[str, Any]]:
    """작성·개선 입력용: 시점(seq)별 그때 알려진 마지막 경과와 장면에 쓰면 안 되는 값(시각·수치)."""
    by_seq = {int(t["seq"]): t for t in timeline}
    out: dict[str, dict[str, Any]] = {}
    for k in sorted(set(seqs) if seqs is not None else by_seq):
        if k not in by_seq:
            continue
        ft, fq = future_tokens(timeline, k)
        t = by_seq[k]
        out[str(k)] = {
            "known_until": f"{t.get('date')} {t.get('time_label') or ''}".strip(),
            "forbidden": sorted(ft) + sorted(fq),
        }
    return out


def future_leak_problems(draft: AuthorDraft, timeline: list[dict[str, Any]]) -> list[str]:
    """장면 시점(as_of_seq) 뒤에야 알려지는 시각·수치가 장면에 보이면 누출."""
    problems: list[str] = []
    by_seq = {int(t["seq"]): t for t in timeline}
    prev = 0
    for scene in draft.scenes:
        k = scene.as_of_seq
        if k not in by_seq:
            problems.append(f"{scene.id}: as_of_seq {k}에 해당하는 타임라인 항목이 없습니다")
            continue
        if k < prev:
            problems.append(f"{scene.id}: 장면 시점이 앞 장면보다 이릅니다")
        prev = k
        fut_t, fut_q = future_tokens(timeline, k)
        clock = times_in(scene.clock_label)
        if clock & fut_t:
            problems.append(f"{scene.id}: 장면 시각 {scene.clock_label}은(는) 아직 일어나지 않은 경과의 시각입니다 (미래 정보)")
        for where, text in _visible_text(scene):
            for t in sorted(times_in(text) & fut_t):
                problems.append(f"{scene.id} {where}: 이후 경과의 시각 {t}이(가) 보입니다 (미래 정보, asOfSeq {k} 이후 값)")
            for q in sorted(quantities_in(text) & fut_q):
                problems.append(f"{scene.id} {where}: 이후에야 알려진 수치 '{q}'가 보입니다 (미래 정보, asOfSeq {k} 이후 값)")
    return problems


def check_scenario(draft: dict[str, Any], parsed: ParsedEvent, timeline: list[dict[str, Any]]) -> list[str]:
    try:
        d = AuthorDraft.model_validate(draft)
    except ValidationError as e:
        return _schema_problems(e, "scenario")
    problems: list[str] = []
    src = source_index(parsed)
    if not MIN_SCENES <= len(d.scenes) <= MAX_SCENES:
        problems.append(f"장면은 {MIN_SCENES}~{MAX_SCENES}개여야 합니다 ({len(d.scenes)}개). 이 직무의 다른 의사결정 지점을 장면으로 더하세요"
                        if len(d.scenes) < MIN_SCENES else f"장면은 {MIN_SCENES}~{MAX_SCENES}개여야 합니다 ({len(d.scenes)}개)")
    scene_ids = [s.id for s in d.scenes]
    if len(set(scene_ids)) != len(scene_ids):
        problems.append("장면 id가 중복됩니다")
    choice_ids = [c.id for s in d.scenes for c in s.choices]
    if len(set(choice_ids)) != len(choice_ids):
        problems.append("선택지 id가 중복됩니다")
    for i, scene in enumerate(d.scenes):
        if scene.seq != i + 1:
            problems.append(f"{scene.id}: seq 순서가 맞지 않습니다")
        if not scene.clock_label.strip():
            problems.append(f"{scene.id}: 장면 시각(clockLabel)이 비어 있습니다")
        if not 2 <= len(scene.choices) <= 4:
            problems.append(f"{scene.id}: 선택지는 2~4개여야 합니다 ({len(scene.choices)}개)")
        best = sum(c.is_best for c in scene.choices)
        if best != 1:
            problems.append(f"{scene.id}: 최선 선택지는 1개여야 합니다 ({best}개)")
        if not scene.visible_info:
            problems.append(f"{scene.id}: 가용 정보(visibleInfo)가 없습니다")
        fields: list[tuple[str, str]] = [("narrative", scene.narrative), ("question", scene.question)]
        fields += [(f"visibleInfo[{j}]", v) for j, v in enumerate(scene.visible_info)]
        for c in scene.choices:
            where = f"{scene.id}/{c.id}"
            if not c.citations:
                problems.append(f"{where}: 근거 인용이 없습니다")
            problems += _citation_problems(where, c.citations, parsed)
            if not (c.why_plausible and c.missed_cues and c.correct_action and c.outcome_text):
                problems.append(f"{where}: 결과·해설 3요소가 비어 있습니다")
            fields += [(f"{c.id} label", c.label), (f"{c.id} outcomeText", c.outcome_text),
                       (f"{c.id} whyPlausible", c.why_plausible), (f"{c.id} missedCues", c.missed_cues),
                       (f"{c.id} correctAction", c.correct_action)]
        problems += _blame_problems(scene.id, "\n".join(t for _, t in fields))
        for name, text in fields:
            problems += [f"{scene.id} {name}: 원문에 없는 수치 '{q}' → 지우거나 원문 값으로 고치세요"
                         for q in sorted(quantities_in(text)) if q not in src]
    problems += _blame_problems("summary·lessons", "\n".join([d.summary, *d.lessons]))
    problems += future_leak_problems(d, timeline)
    return problems


# ---------- 경고 (평가를 막지 않음: 평가자·개선 입력에 참고로 넣는다) ----------


def _refs(citations: Iterable[Any]) -> list[tuple[str, int]]:
    out = []
    for c in citations:
        doc = c.get("document") if isinstance(c, dict) else getattr(c, "document", None)
        page = c.get("page") if isinstance(c, dict) else getattr(c, "page", None)
        if isinstance(doc, str) and isinstance(page, int):
            out.append((doc, page))
    return out


def structure_warnings(draft: dict[str, Any], index: PageIndex) -> list[str]:
    """인용 쪽 내용 일치율이 낮은 항목, 기한(due_text)이 인용 쪽에 없는 조치."""
    try:
        st = StructuredEvent.model_validate(draft)
    except ValidationError:
        return []
    out: list[str] = []
    for label, items, attr in (("timeline", st.timeline, "description"), ("causes", st.causes, "description"),
                               ("actions", st.actions, "description")):
        for i, it in enumerate(items):
            where = f"{label}[{it.seq}]" if label == "timeline" else f"{label}[{i}]"  # type: ignore[attr-defined]
            w = support_warning(where, getattr(it, attr), _refs(it.citations), index, SUPPORT_MIN_STRUCTURE)
            if w:
                out.append(w)
    for i, a in enumerate(st.actions):
        if a.due_text and not squashed_in(a.due_text, _refs(a.citations), index):
            out.append(f"actions[{i}]: 기한 '{a.due_text}'이(가) 인용한 쪽 원문에 없습니다. 원문 표기대로 쓰거나 null로 두세요")
    return out


def _norm_label(text: str) -> str:
    return squash(text).rstrip(".")


def _sentence_warnings(where: str, c: Any, refs: list[tuple[str, int]], index: PageIndex) -> list[str]:
    """문장 단위 경고 (run 49206097636: 평가자의 인용 지적 대부분이 이 두 가지였다).

    - outcomeText가 가정·예상 결과다: 오답을 골랐다면 벌어졌을 일은 보고서에 없으므로 인용할 수 없다
    - missedCues·correctAction·outcomeText의 문장이 인용 쪽과 거의 겹치지 않는다 (지어낸 보고 시한·권한·절차)
    whyPlausible은 당시 판단에 대한 설명이라 문장 단위로는 보지 않는다."""
    out: list[str] = []
    for name, text in (("outcomeText", c.outcome_text), ("missedCues", c.missed_cues), ("correctAction", c.correct_action)):
        for s in sentences(text or ""):
            if name == "outcomeText" and _HYPOTHETICAL.search(s):
                out.append(f"{where} {name}: 가정·예상 결과로 보입니다 ('{s[:40]}'). 보고서에 적힌 실제 경과로 바꾸세요")
                continue
            b = bigrams(s)
            if len(b) < SENTENCE_MIN_BIGRAMS:
                continue
            support = index.support(s, refs)
            if support is not None and support < SUPPORT_MIN_SENTENCE:
                out.append(f"{where} {name}: 인용한 쪽에 없는 내용으로 보입니다 ('{s[:40]}', 일치율 {support:.2f})."
                           " 원문에 있는 내용으로 바꾸거나 문장을 빼세요")
    return out


def scenario_warnings(draft: dict[str, Any], index: PageIndex) -> list[str]:
    """선택지 품질(중복 label·장면 간 같은 정답)과 해설-인용 일치율. outcomeText는 실제 경과라 선택지끼리 같아도 된다."""
    try:
        d = AuthorDraft.model_validate(draft)
    except ValidationError:
        return []
    out: list[str] = []
    best_by_label: dict[str, str] = {}
    for scene in d.scenes:
        labels = [_norm_label(c.label) for c in scene.choices]
        if len(set(labels)) != len(labels):
            out.append(f"{scene.id}: 선택지 label이 중복됩니다. 서로 다른 행동으로 바꾸세요")
        for c in scene.choices:
            if c.is_best:
                key = _norm_label(c.label)
                if key in best_by_label:
                    out.append(f"{scene.id}: 최선 선택지가 {best_by_label[key]}와 같습니다. 장면마다 다른 판단을 묻도록 바꾸세요")
                else:
                    best_by_label[key] = scene.id
            refs = _refs(c.citations)
            if not c.evidence:
                out.append(f"{scene.id}/{c.id}: evidence(인용 쪽 원문 발췌)가 없습니다")
            for q in c.evidence:
                if not evidence_found(q, refs, index):
                    where = [f"{d} {p}쪽" for d, p in index.refs if evidence_found(q, [(d, p)], index)][:2]
                    hint = f" (원문 위치: {', '.join(where)} → 그 쪽을 인용하세요)" if where else " (원문 어디에도 없음 → 원문 그대로 옮기세요)"
                    out.append(f"{scene.id}/{c.id}: evidence '{q[:40]}'이(가) 인용한 쪽 원문과 다릅니다{hint}")
            out += _sentence_warnings(f"{scene.id}/{c.id}", c, refs, index)
            claim = " ".join([c.why_plausible, c.missed_cues, c.correct_action])
            w = support_warning(f"{scene.id}/{c.id} 해설", claim, _refs(c.citations), index, SUPPORT_MIN_CHOICE)
            if w:
                out.append(w)
    return out
