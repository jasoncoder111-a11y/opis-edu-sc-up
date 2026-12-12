"""T2.8 structure: 메타·타임라인·원인·조치·교훈을 JSON으로 추출한다 (generate 프로필, 호출 2회).

1) structure_timeline: 메타데이터 일부 + 타임라인 (개요·사건 경위 쪽)
2) structure_analysis: 원인·조치·교훈 (원인평가·대응·대책·결론 쪽 + 등급평가 의결안건)
사건명·날짜·등급 등 index.csv에 있는 값은 AI가 아니라 원천 값을 그대로 쓴다.
"""
from __future__ import annotations

import re
from typing import Any

from .ai.router import Routed, Router
from .config import EventRef
from .grounding import compact
from .normalize import schema_brief
from .prompt_loader import build_request
from .schemas import Action, Cause, Lesson, ParsedEvent, StructuredEvent, TimelineItem

# (문서, 섹션 제목 정규식). 맞는 섹션이 없으면 그 문서 전체를 쓴다.
TIMELINE_SECTIONS = [("investigation", r"표지|개요|경위|전개과정|전개 과정")]
ANALYSIS_SECTIONS = [
    ("investigation", r"표지|원인|대응|대책|결론"),
    ("grade", r"원인|시정조치|대책|등급평가 수행|심층방어|등급평가 결과"),
]


def event_brief(ref: EventRef) -> dict[str, Any]:
    return {
        "event_id": ref.id,
        "title": ref.title,
        "unit": ref.unit,
        "event_date": ref.event_date,
        "event_time": ref.event_time,
        "ines_grade": ref.ines_grade,
        "safety_culture_upgrade": ref.safety_culture_upgrade,
    }


_compact = compact

STRUCTURE_SCHEMA_EXCLUDE = ("status", "qa_status", "qa_iterations")
META_EXTRACT_KEYS = "metadata에는 report_no, reactor_type, report_basis, citations 네 키만 쓴다."


def structure_schema() -> str:
    return schema_brief(StructuredEvent, by_alias=False, exclude=STRUCTURE_SCHEMA_EXCLUDE)


def select_sources(parsed: ParsedEvent, spec: list[tuple[str, str]]) -> list[dict[str, Any]]:
    """섹션 제목으로 쪽을 골라 [{document, page, section, text}]로 만든다 (쪽 번호 = 인용 번호)."""
    out: list[dict[str, Any]] = []
    for kind, pattern in spec:
        doc = parsed.doc(kind)
        if doc is None:
            continue
        pages: set[int] = set()
        for s in doc.sections:
            if re.search(pattern, s.title):
                pages.update(range(s.start_page, s.end_page + 1))
        if not pages:
            pages = set(range(1, doc.page_count + 1))
        for n in sorted(pages):
            text = _compact(doc.pages[n - 1].text)
            if not text:
                continue
            secs = doc.sections_on(n)
            out.append({
                "document": kind,
                "page": n,
                "section": f"{secs[-1].number} {secs[-1].title}" if secs else None,
                "text": text,
            })
    return out


def merge_structure(ref: EventRef, timeline_part: dict[str, Any], analysis_part: dict[str, Any]) -> dict[str, Any]:
    extracted = timeline_part.get("metadata") or {}
    metadata = {
        **event_brief(ref),
        "agenda_no": ref.agenda_no,
        "reactor_type": extracted.get("reactor_type"),
        "report_no": extracted.get("report_no"),
        "report_basis": extracted.get("report_basis"),
        "citations": extracted.get("citations") or [],
    }
    return {
        "event_id": ref.id,
        "status": "draft",
        "metadata": metadata,
        "timeline": timeline_part.get("timeline", []),
        "causes": analysis_part.get("causes", []),
        "actions": analysis_part.get("actions", []),
        "lessons": analysis_part.get("lessons", []),
    }


def generate_structure(router: Router, ref: EventRef, parsed: ParsedEvent) -> tuple[dict[str, Any], list[Routed], dict[str, str]]:
    brief = event_brief(ref)
    req1, v1 = build_request("structure_timeline", {
        "event": brief,
        "output_schema": schema_brief(TimelineItem, by_alias=False) + "\n" + META_EXTRACT_KEYS,
        "sources": select_sources(parsed, TIMELINE_SECTIONS),
    })
    part1, r1 = router.generate_json("generate", req1)
    req2, v2 = build_request(
        "structure_analysis",
        {"event": brief, "timeline": part1.get("timeline", []),
         "output_schema": "\n".join(schema_brief(m, by_alias=False) for m in (Cause, Action, Lesson)),
         "sources": select_sources(parsed, ANALYSIS_SECTIONS)},
    )
    part2, r2 = router.generate_json("generate", req2)
    return merge_structure(ref, part1, part2), [r1, r2], {**v1, **v2}
