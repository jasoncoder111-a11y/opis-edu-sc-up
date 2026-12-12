"""결정적 정규화: 스키마 밖 키 삭제, 원천 메타 복원, 교훈 3개로 자르기, 프롬프트용 스키마 요약."""
from __future__ import annotations

from typing import Any

from pipeline.config import EventRef
from pipeline.grounding import PageIndex
from pipeline.normalize import normalize_scenario, normalize_structure, schema_brief, strip_unknown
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
