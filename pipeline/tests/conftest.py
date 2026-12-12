from __future__ import annotations

import copy
from typing import Any

import pytest

from pipeline.ai.fake import fake_author_scenario, fake_structure_analysis, fake_structure_timeline
from pipeline.config import EventRef, load_event
from pipeline.parse import parse_event
from pipeline.schemas import ParsedEvent
from pipeline.structure import ANALYSIS_SECTIONS, TIMELINE_SECTIONS, event_brief, merge_structure, select_sources

EVENT_ID = "2025-09-19_월성2호기"


@pytest.fixture(scope="session")
def ref() -> EventRef:
    return load_event(EVENT_ID)


@pytest.fixture(scope="session")
def parsed(ref: EventRef) -> ParsedEvent:
    return parse_event(ref)


@pytest.fixture(scope="session")
def _structured(ref: EventRef, parsed: ParsedEvent) -> dict[str, Any]:
    part1 = fake_structure_timeline({"sources": select_sources(parsed, TIMELINE_SECTIONS)})
    part2 = fake_structure_analysis({"sources": select_sources(parsed, ANALYSIS_SECTIONS)})
    return merge_structure(ref, part1, part2)


@pytest.fixture
def structured(_structured: dict[str, Any]) -> dict[str, Any]:
    return copy.deepcopy(_structured)


@pytest.fixture
def scenario_draft(ref: EventRef, structured: dict[str, Any]) -> dict[str, Any]:
    return fake_author_scenario({"job_mode": "maintenance", "structured": structured, "event": event_brief(ref)})


FIXED_NOW = "2026-12-12T00:00:00+00:00"
