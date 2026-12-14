"""결정적 정규화: 스키마 밖 키 삭제, 원천 메타 복원, 교훈 3개로 자르기, 프롬프트용 스키마 요약."""
from __future__ import annotations

from typing import Any

from pipeline.config import EventRef
from pipeline.grounding import PageIndex
from pipeline.normalize import (
    normalize_scenario,
    normalize_structure,
    schema_brief,
    strip_unknown,
)
from pipeline.qa.rules import check_scenario, check_structure
from pipeline.run import fixed_metadata
from pipeline.schemas import AuthorDraft, ParsedEvent, StructuredEvent


def test_구조화_메타의_추가_키를_지우고_원천값을_복원(structured: dict[str, Any], parsed: ParsedEvent, ref: EventRef) -> None:
    structured["metadata"].update({"total_leakage_kg": 1146.7, "public_dose_mSv_yr": 0.001})
    structured["metadata"]["title"] = "AI가 바꾼 제목"
    structured["causes"][0]["confidence"] = "high"
    assert any("Extra inputs" in p for p in check_structure(structured, parsed))
    fixed, notes = normalize_structure(structured, fixed_metadata(ref), PageIndex(parsed))
    assert check_structure(fixed, parsed) == []
    assert fixed["metadata"]["title"] == ref.title
    assert "total_leakage_kg" not in fixed["metadata"] and "confidence" not in fixed["causes"][0]
    assert any("metadata.total_leakage_kg" in n for n in notes) and any("causes[0].confidence" in n for n in notes)
    assert any("metadata.title" in n for n in notes)
    assert "total_leakage_kg" in structured["metadata"]  # 원본은 건드리지 않는다


def test_시나리오_교훈_6개는_3개로_추가_키는_삭제(scenario_draft: dict[str, Any], parsed: ParsedEvent, structured: dict[str, Any]) -> None:
    scenario_draft["lessons"] = [f"교훈 {i}이에요" for i in range(6)]
    scenario_draft["scenes"][0]["choices"][0]["confidence"] = 0.9
    scenario_draft["notes"] = "x"
    fixed, notes = normalize_scenario(scenario_draft, PageIndex(parsed))
    assert fixed["lessons"] == ["교훈 0이에요", "교훈 1이에요", "교훈 2이에요"]
    assert "notes" not in fixed and "confidence" not in fixed["scenes"][0]["choices"][0]
    assert check_scenario(fixed, parsed, structured["timeline"]) == []
    assert any("lessons 6개" in n for n in notes)


def test_strip_unknown은_alias와_필드명을_모두_허용() -> None:
    data = {"title": "t", "causeChain": ["a"], "cause_chain": ["b"], "bogus": 1, "scenes": [{"asOfSeq": 1, "zzz": 2}]}
    dropped = strip_unknown(AuthorDraft, data)
    assert sorted(dropped) == ["bogus", "scenes[0].zzz"]
    assert "causeChain" in data and "cause_chain" in data


def test_스키마_요약() -> None:
    brief = schema_brief(AuthorDraft)
    assert "lessons: [문자열] 1~3개" in brief and "asOfSeq: 정수(≥1)" in brief and "DraftChoice {" in brief and "evidence?" in brief
    st = schema_brief(StructuredEvent, by_alias=False, exclude=("status", "qa_status", "qa_iterations"))
    assert "qa_status" not in st and "EventMetadata {" in st and "total_leakage_kg" not in st
    assert '"direct" | "contributing" | "root"' in st


def test_조금_바뀐_근거_발췌는_원문_구간으로_맞춘다(scenario_draft: dict[str, Any], parsed: ParsedEvent) -> None:
    c = scenario_draft["scenes"][0]["choices"][0]
    # 원문(14쪽): "승인된 작업계획서 없이 중요작업전회의를 개최함에 따라 작업에 참여하는 작업자와 중수전담조가"
    c["evidence"] = ["승인된 작업계획서 없이 중요작업전회의를 개최함에 따라 작업 참여자와 중수전담조가", "원문에 전혀 없는 문장입니다"]
    c["citations"] = [{"document": "investigation", "page": 11}]
    fixed, notes = normalize_scenario(scenario_draft, PageIndex(parsed))
    fc = fixed["scenes"][0]["choices"][0]
    assert "작업에 참여하는" in fc["evidence"][0] and fc["evidence"][1] == "원문에 전혀 없는 문장입니다"
    assert {"document": "investigation", "page": 14} in fc["citations"]
    assert any("evidence[0]를 원문 구간으로 맞춤" in n for n in notes)


def test_미래_값이_든_가용정보는_다른_항목이_있을_때만_뺀다(scenario_draft: dict[str, Any], parsed: ParsedEvent, structured: dict[str, Any]) -> None:
    tl = structured["timeline"]
    seq_1810 = next(t["seq"] for t in tl if t["time_label"] == "18:10")
    s1 = scenario_draft["scenes"][0]
    s1["asOfSeq"], s1["clockLabel"] = seq_1810, "18:10"
    s1["visibleInfo"] = ["18:10 배수 및 해압 완료 판단", "04:32 감속재 펌프 정지(7,436 mm)"]
    fixed, notes = normalize_scenario(scenario_draft, PageIndex(parsed), tl)
    assert fixed["scenes"][0]["visibleInfo"] == ["18:10 배수 및 해압 완료 판단"] and any("visibleInfo 1개 삭제" in n for n in notes)
    s1["visibleInfo"] = ["04:32 감속재 펌프 정지(7,436 mm)"]  # 다 지우면 비니까 그대로 두고 규칙 검사·개선에 맡긴다
    fixed, _ = normalize_scenario(scenario_draft, PageIndex(parsed), tl)
    assert fixed["scenes"][0]["visibleInfo"] == s1["visibleInfo"]


def test_최상위로_빠진_장면은_scenes로_옮긴다(scenario_draft: dict[str, Any], parsed: ParsedEvent) -> None:
    stray = scenario_draft["scenes"].pop()
    scenario_draft["s9"] = {k: v for k, v in stray.items() if k != "id"}
    fixed, notes = normalize_scenario(scenario_draft, PageIndex(parsed))
    assert "s9" not in fixed and fixed["scenes"][-1]["id"] == "s9" and any("'s9'" in n for n in notes)


def test_미래_값이_든_narrative_missedCues_문장만_뺀다(scenario_draft: dict[str, Any], parsed: ParsedEvent,
                                                    structured: dict[str, Any]) -> None:
    """운영 실행에서 검수루프를 가장 많이 막은 규칙(미래 정보 누출)을 AI 호출 없이 먼저 지운다."""
    tl = structured["timeline"]
    seq_1810 = next(t["seq"] for t in tl if t["time_label"] == "18:10")
    s1 = scenario_draft["scenes"][0]
    s1["asOfSeq"], s1["clockLabel"] = seq_1810, "18:10"
    s1["narrative"] = "지금 배수 작업이 끝나갑니다. 04:32에 감속재 펌프가 정지했습니다."
    s1["choices"][0]["missedCues"] = "수위 표시를 다시 볼 수 있었습니다. 04:32 정지는 이때 알 수 없습니다."
    fixed, notes = normalize_scenario(scenario_draft, PageIndex(parsed), tl)
    fs1 = fixed["scenes"][0]
    assert fs1["narrative"] == "지금 배수 작업이 끝나갑니다."
    assert fs1["choices"][0]["missedCues"] == "수위 표시를 다시 볼 수 있었습니다."
    assert any("narrative: 이후 값·원문에 없는 수치가 든 문장 1개 삭제" in n for n in notes)
    assert any("missedCues: 이후 값·원문에 없는 수치가 든 문장 1개 삭제" in n for n in notes)


def test_문장이_다_미래_값이면_그대로_두고_규칙에_맡긴다(scenario_draft: dict[str, Any], parsed: ParsedEvent,
                                                   structured: dict[str, Any]) -> None:
    tl = structured["timeline"]
    seq_1810 = next(t["seq"] for t in tl if t["time_label"] == "18:10")
    s1 = scenario_draft["scenes"][0]
    s1["asOfSeq"], s1["clockLabel"] = seq_1810, "18:10"
    s1["narrative"] = "04:32에 감속재 펌프가 정지했습니다."
    fixed, _ = normalize_scenario(scenario_draft, PageIndex(parsed), tl)
    assert fixed["scenes"][0]["narrative"] == s1["narrative"]


def test_원문에_없는_수치가_든_문장도_뺀다(scenario_draft: dict[str, Any], parsed: ParsedEvent,
                                      structured: dict[str, Any]) -> None:
    """모델이 시각 차이를 계산해 넣은 값('약 44분간')은 원문에 없어 규칙 검사를 막는다."""
    tl = structured["timeline"]
    s1 = scenario_draft["scenes"][0]
    s1["asOfSeq"], s1["clockLabel"] = tl[0]["seq"], tl[0]["time_label"]
    s1["narrative"] = "수위가 내려가는 중입니다. 누설은 약 44분간 이어졌습니다."
    fixed, notes = normalize_scenario(scenario_draft, PageIndex(parsed), tl)
    assert fixed["scenes"][0]["narrative"] == "수위가 내려가는 중입니다."
    assert any("원문에 없는 수치가 든 문장 1개 삭제" in n for n in notes)
    assert not [p for p in check_scenario(fixed, parsed, tl) if "44분" in p]


def test_선택_후_공개되는_글도_원문에_없는_수치가_든_문장은_뺀다(scenario_draft: dict[str, Any], parsed: ParsedEvent,
                                                         structured: dict[str, Any]) -> None:
    """run 49199954589: outcomeText의 '1시간' 하나로 other 직무가 두 회차 내내 평가를 못 받았다."""
    tl = structured["timeline"]
    c = scenario_draft["scenes"][0]["choices"][0]
    kept = "13:43에 작업오더가 승인됐습니다."
    c["outcomeText"] = kept + " 그 뒤 약 44분간 누설이 이어졌습니다."
    c["correctAction"] = "44분 안에 다시 확인해요."  # 문장이 하나뿐이면 지우지 않는다
    fixed, notes = normalize_scenario(scenario_draft, PageIndex(parsed), tl)
    f = fixed["scenes"][0]["choices"][0]
    assert f["outcomeText"] == kept and f["correctAction"] == "44분 안에 다시 확인해요."  # 이후 시각이 든 원래 문장은 남는다
    assert any("outcomeText: 이후 값·원문에 없는 수치가 든 문장 1개 삭제" in n for n in notes)
    assert [p for p in check_scenario(fixed, parsed, tl) if "44분" in p]  # 남은 것은 규칙 검사가 지적한다


def test_evidence는_3개까지만_남긴다(scenario_draft: dict[str, Any], parsed: ParsedEvent, structured: dict[str, Any]) -> None:
    """run 49199954589: evidence 4개(스키마는 최대 3개) 때문에 maintenance 한 회차가 평가 없이 지나갔다."""
    c = scenario_draft["scenes"][0]["choices"][0]
    c["evidence"] = [f"발췌 {i}" for i in range(4)]
    assert any("at most 3" in p for p in check_scenario(scenario_draft, parsed, structured["timeline"]))
    fixed, notes = normalize_scenario(scenario_draft, PageIndex(parsed), structured["timeline"])
    assert len(fixed["scenes"][0]["choices"][0]["evidence"]) == 3 and any("evidence 4개" in n for n in notes)
    assert not any("at most 3" in p for p in check_scenario(fixed, parsed, structured["timeline"]))
