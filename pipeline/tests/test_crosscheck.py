"""교차 검수 결과 검사 (pipeline/crosscheck.py): 실제 사건 하나로 정상·빠짐·지어낸 인용·바뀐 파일을 확인한다."""
from __future__ import annotations

import copy
import json

import pytest

from pipeline import crosscheck as cc
from pipeline.config import load_event
from pipeline.grounding import PageIndex, evidence_found
from pipeline.parse import parse_event

EVENT = "2014-08-25_고리2호기"


@pytest.fixture(scope="module")
def case():
    index = PageIndex(parse_event(load_event(EVENT)))
    draft = json.loads(cc.scenario_file(EVENT, "operator").read_text(encoding="utf-8"))
    scenes = []
    for s in draft["scenes"]:
        choices = []
        for c in s["choices"]:
            quote = c["evidence"][0]
            cite = next(x for x in c["citations"] if evidence_found(quote, [(x["document"], x["page"])], index))
            choices.append({"id": c["id"], "reason": "확인", "document": cite["document"], "page": cite["page"], "quote": quote})
        scenes.append({"id": s["id"], "choices": choices, "issues": []})
    return draft, {"mode": "operator", "blob": "b1", "verdict": cc.PASS, "scenes": scenes}, index


def problems(case, change=None, blob="b1"):
    draft, result, index = case
    result = copy.deepcopy(result)
    if change:
        change(result)
    return cc.scenario_problems("operator", draft, result, blob, index)


def test_ok(case):
    assert problems(case) == []


def test_missing_result(case):
    draft, _, index = case
    assert cc.scenario_problems("operator", draft, None, "b1", index) == ["operator: 결과 없음"]


def test_changed_file(case):
    assert any("다시 검수" in p for p in problems(case, blob="b2"))


@pytest.mark.parametrize(("change", "text"), [
    (lambda r: r["scenes"].pop(), "장면 누락"),
    (lambda r: r["scenes"][0]["choices"].pop(), "선택지 누락"),
    (lambda r: r["scenes"][0]["choices"][0].update(quote="원문에 없는 문장을 일부러 넣었습니다"), "없는 인용문"),
    (lambda r: r["scenes"][0]["choices"][0].update(quote="짧음"), "너무 짧음"),
    (lambda r: r["scenes"][0]["choices"][0].update(reason=" "), "판단 이유 없음"),
    (lambda r: r.update(verdict="OK"), "판정 값이 잘못됨"),
    (lambda r: r.update(verdict=cc.ASK), "지적이 없음"),
    (lambda r: r["scenes"][0]["issues"].append({"severity": "높음", "problem": "시각이 다름"}), "있는데 통과"),
    (lambda r: r["scenes"][0]["issues"].append({"severity": "심각", "problem": "x"}), "지적 형식 오류"),
])
def test_problem(case, change, text):
    assert any(text in p for p in problems(case, change))
