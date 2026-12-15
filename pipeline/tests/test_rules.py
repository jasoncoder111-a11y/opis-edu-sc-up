"""T2.11 규칙 검사: 인용 쪽 존재, 원문 대조, 최선 1개, 미래 정보 누출."""
from __future__ import annotations

from typing import Any

from pipeline.qa.rules import check_scenario, check_structure
from pipeline.schemas import ParsedEvent


def _scene_at(draft: dict[str, Any], structured: dict[str, Any], seq: int) -> dict[str, Any]:
    """as_of_seq가 seq인 장면 하나로 줄인 초안 (시점 앞의 정보만 보이게)."""
    tl = {t["seq"]: t for t in structured["timeline"]}
    scene = draft["scenes"][0]
    scene["asOfSeq"] = seq
    scene["clockLabel"] = tl[seq]["time_label"].split("~")[-1]
    scene["narrative"] = tl[seq]["description"]
    scene["visibleInfo"] = [tl[seq]["description"]]
    draft["scenes"] = [scene]
    return draft


def _rules(draft: dict[str, Any], structured: dict[str, Any], parsed: ParsedEvent) -> list[str]:
    """장면 하나로 줄인 초안용: 장면 수 규칙은 빼고 본다."""
    return [p for p in check_scenario(draft, parsed, structured["timeline"]) if not p.startswith("장면은")]


def test_구조화_규칙_통과(structured: dict[str, Any], parsed: ParsedEvent) -> None:
    assert check_structure(structured, parsed) == []


def test_없는_쪽_인용(structured: dict[str, Any], parsed: ParsedEvent) -> None:
    structured["causes"][0]["citations"] = [{"document": "investigation", "page": 99}]
    assert any("99쪽은 없습니다" in p for p in check_structure(structured, parsed))


def test_인용한_쪽에_시각이_없으면_실패(structured: dict[str, Any], parsed: ParsedEvent) -> None:
    structured["timeline"][0]["citations"] = [{"document": "investigation", "page": 30}]
    assert any("인용한 쪽 원문에 없습니다" in p for p in check_structure(structured, parsed))


def test_원문에_없는_수치(structured: dict[str, Any], parsed: ParsedEvent) -> None:
    structured["timeline"][0]["description"] += " 누설량 999.9 kg"
    assert any("원문에 없는 수치 '999.9kg'" in p for p in check_structure(structured, parsed))


def test_시간순이_아니면_실패(structured: dict[str, Any], parsed: ParsedEvent) -> None:
    tl = structured["timeline"]
    assert (tl[1]["time_label"], tl[2]["time_label"]) == ("10:00", "10:30")
    tl[1]["time_label"], tl[2]["time_label"] = "10:30", "10:00"
    assert any("시간순" in p for p in check_structure(structured, parsed))


def test_초까지_적힌_시각_허용_순서(structured: dict[str, Any], parsed: ParsedEvent) -> None:
    from pipeline.schemas import StructuredEvent

    tl = structured["timeline"]
    for ok in ("20:55:50", "20:44~20:55:50", "20:44:05~20:56", "9:05:07"):
        tl[0]["time_label"] = ok
        StructuredEvent.model_validate(structured)
    for bad in ("20:55:5", "55:50:", "20:55:50:10", "2055", "20:55~"):
        tl[0]["time_label"] = bad
        assert any("time_label" in p for p in check_structure(structured, parsed)), bad
    # 20:55:50은 20:55보다 늦다
    tl[0]["time_label"] = None
    assert (tl[1]["time_label"], tl[2]["time_label"]) == ("10:00", "10:30")
    tl[1]["time_label"], tl[2]["time_label"] = "10:00:30", "10:00"
    assert any("시간순" in p for p in check_structure(structured, parsed))
    tl[1]["time_label"], tl[2]["time_label"] = "10:00", "10:00:30"
    assert not any("시간순" in p for p in check_structure(structured, parsed))


def test_초까지_적힌_시각은_인용_쪽에_초까지_있어야(structured: dict[str, Any], parsed: ParsedEvent) -> None:
    p = parsed.model_copy(deep=True)
    c = structured["timeline"][0]["citations"][0]
    page = next(pg for pg in p.doc(c["document"]).pages if pg.page == c["page"])
    page.text += "\n- 23:59:58 원자로 정지"
    structured["timeline"][0]["time_label"] = "23:59:58"
    assert not any("시각" in x and "원문에 없습니다" in x for x in check_structure(structured, p))
    structured["timeline"][0]["time_label"] = "23:59:57"
    assert any("시각 23:59:57" in x for x in check_structure(structured, p))
    structured["timeline"][0]["time_label"] = "23:59"  # 원문은 23:59:58만 적었다 → 분만 쓰면 원문과 다르다
    assert any("시각 23:59이" in x for x in check_structure(structured, p))


def test_시나리오_규칙_통과(scenario_draft: dict[str, Any], structured: dict[str, Any], parsed: ParsedEvent) -> None:
    assert check_scenario(scenario_draft, parsed, structured["timeline"]) == []


def test_미래_정보_누출을_잡는다(scenario_draft: dict[str, Any], structured: dict[str, Any], parsed: ParsedEvent) -> None:
    # 18:10(배수·해압 완료 판단) 시점 장면에, 다음 날 12:03에야 알려진 누설량과 04:00 누설 확인이 보인다
    seq_1810 = next(t["seq"] for t in structured["timeline"] if t["time_label"] == "18:10")
    draft = _scene_at(scenario_draft, structured, seq_1810)
    assert _rules(draft, structured, parsed) == []
    draft["scenes"][0]["visibleInfo"].append("필터 격실에서 약 265.4 kg 누설수 회수")
    draft["scenes"][0]["narrative"] += " 04:00 재점검에서 누설이 확인됐습니다."
    problems = check_scenario(draft, parsed, structured["timeline"])
    assert any("265.4kg" in p and "미래 정보" in p for p in problems)
    assert any("04:00" in p and "미래 정보" in p for p in problems)


def test_장면_시각이_미래면_누출(scenario_draft: dict[str, Any], structured: dict[str, Any], parsed: ParsedEvent) -> None:
    seq_1810 = next(t["seq"] for t in structured["timeline"] if t["time_label"] == "18:10")
    draft = _scene_at(scenario_draft, structured, seq_1810)
    draft["scenes"][0]["clockLabel"] = "02:10"
    assert any("장면 시각" in p for p in check_scenario(draft, parsed, structured["timeline"]))


def test_결과_해설에는_이후_정보를_써도_된다(scenario_draft: dict[str, Any], structured: dict[str, Any], parsed: ParsedEvent) -> None:
    seq_1810 = next(t["seq"] for t in structured["timeline"] if t["time_label"] == "18:10")
    draft = _scene_at(scenario_draft, structured, seq_1810)
    draft["scenes"][0]["choices"][0]["outcomeText"] = "다음 날 12:03 약 265.4 kg 누설이 확인됐어요."
    assert _rules(draft, structured, parsed) == []
    draft["scenes"][0]["choices"][0]["missedCues"] = "04:00 재점검에서 누설이 확인됐어요."  # 놓친 단서는 그때 보였던 것만
    assert any("missedCues" in p and "04:00" in p for p in _rules(draft, structured, parsed))


def test_최선_선택지는_정확히_하나(scenario_draft: dict[str, Any], structured: dict[str, Any], parsed: ParsedEvent) -> None:
    for c in scenario_draft["scenes"][0]["choices"]:
        c["isBest"] = True
    assert any("최선 선택지는 1개" in p for p in check_scenario(scenario_draft, parsed, structured["timeline"]))


def test_선택지는_2개에서_4개(scenario_draft: dict[str, Any], structured: dict[str, Any], parsed: ParsedEvent) -> None:
    scenario_draft["scenes"][0]["choices"] = scenario_draft["scenes"][0]["choices"][:1]
    problems = check_scenario(scenario_draft, parsed, structured["timeline"])
    assert any("2~4개" in p for p in problems)


def test_비난_표현과_쪽_없는_인용(scenario_draft: dict[str, Any], structured: dict[str, Any], parsed: ParsedEvent) -> None:
    c = scenario_draft["scenes"][0]["choices"][1]
    c["whyPlausible"] = "작업자 실수였어요."
    c["citations"] = [{"document": "investigation", "section": "3.2"}]
    problems = check_scenario(scenario_draft, parsed, structured["timeline"])
    assert any("비난 표현" in p for p in problems)
    assert any("쪽 번호가 없습니다" in p for p in problems)


def test_스키마가_틀리면_스키마_문제만(structured: dict[str, Any], parsed: ParsedEvent) -> None:
    problems = check_scenario({"title": "x"}, parsed, structured["timeline"])
    assert problems and all("스키마" in p for p in problems)


def test_장면_시점별_금지값(structured: dict[str, Any]) -> None:
    from pipeline.qa.rules import scene_limits

    seq_1810 = next(t["seq"] for t in structured["timeline"] if t["time_label"] == "18:10")
    lim = scene_limits(structured["timeline"])[str(seq_1810)]
    assert lim["known_until"] == "2025-09-18 18:10"
    assert "04:00" in lim["forbidden"] and "7436mm" in lim["forbidden"] and "265.4kg" in lim["forbidden"]
    assert "18:10" not in lim["forbidden"] and "17:40" not in lim["forbidden"]
    assert list(scene_limits(structured["timeline"], [seq_1810, 999])) == [str(seq_1810)]


def test_구조화_경고_기한과_내용_일치율(structured: dict[str, Any], parsed: ParsedEvent) -> None:
    from pipeline.grounding import PageIndex
    from pipeline.qa.rules import structure_warnings

    idx = PageIndex(parsed)
    assert structure_warnings(structured, idx) == []
    structured["actions"][0]["due_text"] = "'27.12"
    structured["causes"][0]["description"] = "감속재정화계통 누설감지기(ME-28)를 설계도면과 일치되도록 이설 설치"
    structured["causes"][0]["citations"] = [{"document": "investigation", "page": 11}]
    ws = structure_warnings(structured, idx)
    assert any("actions[0]" in w and "'27.12" in w for w in ws)
    assert any("causes[0]" in w and "일치율" in w for w in ws)
    assert check_structure(structured, parsed) == []  # 경고는 규칙 실패가 아니다


def test_시나리오_경고_중복_선택지와_같은_정답(scenario_draft: dict[str, Any], parsed: ParsedEvent) -> None:
    from pipeline.grounding import PageIndex
    from pipeline.qa.rules import scenario_warnings

    s1 = scenario_draft["scenes"][0]
    s1["choices"][1]["label"] = s1["choices"][2]["label"]
    ws = scenario_warnings(scenario_draft, PageIndex(parsed))
    assert any(w.startswith("s1: 선택지 label이 중복") for w in ws)
    assert any("최선 선택지가 s1와 같습니다" in w for w in ws)  # 가짜 초안은 장면마다 같은 정답 문구


def test_가정_결과와_인용_쪽에_없는_문장은_문장_단위로_경고(scenario_draft: dict[str, Any], parsed: ParsedEvent) -> None:
    """run 49206097636: 오답의 outcomeText를 가정으로 쓰거나, 원문에 없는 보고 시한·권한을 지어낸 문장이 인용 감점의 대부분이었다."""
    from pipeline.grounding import PageIndex
    from pipeline.qa.rules import scenario_warnings

    idx = PageIndex(parsed)
    before = [w for w in scenario_warnings(scenario_draft, idx) if "가정·예상" in w or "인용한 쪽에 없는 내용" in w]
    a, b = scenario_draft["scenes"][0]["choices"][:2]
    a["outcomeText"] = "비상조치계획을 확인했더라면 누설 확대를 막을 수 있었어요."
    b["missedCues"] = "내부 결재만으로는 법적 보고 의무를 충족하지 못한다는 점을 간과하기 쉬워요."
    b["whyPlausible"] = "내부 결재만으로는 법적 보고 의무를 충족하지 못한다는 점을 간과하기 쉬워요."  # whyPlausible은 보지 않는다
    ws = [w for w in scenario_warnings(scenario_draft, idx) if w not in before]
    assert any(w.startswith(f"s1/{a['id']} outcomeText: 가정·예상 결과") for w in ws)
    assert any(w.startswith(f"s1/{b['id']} missedCues: 인용한 쪽에 없는 내용") for w in ws)
    assert not any("whyPlausible" in w for w in ws)


def test_근거_발췌가_인용_쪽에_없으면_경고(scenario_draft: dict[str, Any], parsed: ParsedEvent) -> None:
    from pipeline.grounding import PageIndex
    from pipeline.qa.rules import scenario_warnings

    idx = PageIndex(parsed)
    assert not any("evidence" in w for w in scenario_warnings(scenario_draft, idx))  # 가짜 초안의 발췌는 원문 그대로
    c = scenario_draft["scenes"][0]["choices"][0]
    c["evidence"] = ["누설감지기(ME-28) 이설 설치"]
    c["citations"] = [{"document": "investigation", "page": 11}]
    scenario_draft["scenes"][0]["choices"][1]["evidence"] = ["원문에 전혀 없는 문장입니다"]
    ws = scenario_warnings(scenario_draft, idx)
    assert any(f"s1/{c['id']}: evidence" in w and "investigation 24쪽" in w for w in ws)
    assert any("원문 어디에도 없음" in w for w in ws)


def test_원문에_없는_수치는_필드_위치까지(scenario_draft: dict[str, Any], structured: dict[str, Any], parsed: ParsedEvent) -> None:
    scenario_draft["scenes"][0]["choices"][1]["missedCues"] += " 볼트 22개"
    cid = scenario_draft["scenes"][0]["choices"][1]["id"]
    problems = check_scenario(scenario_draft, parsed, structured["timeline"])
    assert f"s1 {cid} missedCues: 원문에 없는 수치 '22개' → 지우거나 원문 값으로 고치세요" in problems


def test_장면은_3개에서_5개(scenario_draft: dict[str, Any], structured: dict[str, Any], parsed: ParsedEvent) -> None:
    scenario_draft["scenes"] = scenario_draft["scenes"][:1]
    assert any(p.startswith("장면은 3~5개") for p in check_scenario(scenario_draft, parsed, structured["timeline"]))
