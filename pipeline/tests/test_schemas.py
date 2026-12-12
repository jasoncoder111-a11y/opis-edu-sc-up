"""스키마: 앱 Scenario 모양과 같은지, 인용이 없는 항목을 거부하는지."""
from __future__ import annotations

import json
from typing import Any

import pytest
from pydantic import ValidationError

from pipeline.author import export_scenario
from pipeline.config import REPO_ROOT
from pipeline.schemas import AppScenario, AuthorDraft, StructuredEvent


def test_앱_예시_시나리오가_같은_모양이다() -> None:
    sample = json.loads((REPO_ROOT / "data/samples/wolseong2-2025-maintenance.json").read_text(encoding="utf-8"))
    app = AppScenario.model_validate(sample)
    # camelCase로 다시 내보내면 원본과 같다 (src/domain/scenario.ts 호환)
    assert app.model_dump(by_alias=True, exclude_none=True) == sample


def test_구조화_결과가_스키마를_통과한다(structured: dict[str, Any]) -> None:
    st = StructuredEvent.model_validate(structured)
    assert st.status == "draft"
    assert st.metadata.report_no == "2025-07호(250919W2)"
    assert st.metadata.ines_grade == 1 and st.metadata.safety_culture_upgrade is True
    assert len(st.timeline) >= 20
    assert {c.level for c in st.causes} >= {"direct", "root"}
    assert {a.term for a in st.actions} == {"short", "long"}


def test_인용_없는_항목은_거부한다(structured: dict[str, Any]) -> None:
    structured["timeline"][0]["citations"] = []
    with pytest.raises(ValidationError):
        StructuredEvent.model_validate(structured)


def test_원인유형_태그는_정해진_값만(structured: dict[str, Any]) -> None:
    structured["causes"][0]["cause_tags"] = ["아무거나"]
    with pytest.raises(ValidationError):
        StructuredEvent.model_validate(structured)


def test_초안을_앱_시나리오로_내보낸다(scenario_draft: dict[str, Any]) -> None:
    draft = AuthorDraft.model_validate(scenario_draft)
    app, anchors = export_scenario(draft, "2025-09-19_월성2호기", "maintenance", "passed")
    assert app["id"] == "2025-09-19_월성2호기-maintenance"
    assert app["status"] == "draft" and app["isSample"] is False and app["qaStatus"] == "passed"
    assert "asOfSeq" not in app["scenes"][0]  # 앱 모양에는 없다
    assert anchors[0]["scene_id"] == "s1" and anchors[0]["as_of_seq"] >= 1
    AppScenario.model_validate(app)
