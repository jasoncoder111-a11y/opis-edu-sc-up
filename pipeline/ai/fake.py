"""결정적 가짜 어댑터 (04_TRD 14.4). 네트워크·무료 한도를 쓰지 않는다.

`--model fake`와 테스트에서 쓴다. 기본 응답기는 프롬프트에 넣은 입력(payload)을 정규식으로 읽어
보고서 구조에 맞는 그럴듯한 JSON을 만든다. **AI 생성물이 아니며** 출처에는 모델명 `fake/*`로 남는다.
"""
from __future__ import annotations

import json
import re
from collections.abc import Callable
from typing import Any

from .port import Completion, Err, GenerateRequest, Ok, Result

Responder = Callable[[dict[str, Any]], Any]


class FakeGenerator:
    def __init__(self, model: str = "fake/generator-v1", responders: dict[str, Responder] | None = None) -> None:
        self.model = model
        self.responders = {**DEFAULT_RESPONDERS, **(responders or {})}
        self.requests: list[GenerateRequest] = []

    def generate(self, req: GenerateRequest) -> Result:
        self.requests.append(req)
        fn = self.responders.get(req.task)
        if fn is None:
            return Err("bad_output", f"가짜 응답기 없음: {req.task}", retryable=False)
        out = fn(req.payload)
        text = out if isinstance(out, str) else json.dumps(out, ensure_ascii=False)
        return Ok(Completion(text=text, model=self.model, finish_reason="stop"))


class ScriptedGenerator:
    """정해진 결과를 차례로 돌려주는 테스트 대역 (Result 또는 dict/str)."""

    def __init__(self, model: str, script: list[Result | dict[str, Any] | str]) -> None:
        self.model = model
        self.script = list(script)
        self.requests: list[GenerateRequest] = []

    def generate(self, req: GenerateRequest) -> Result:
        self.requests.append(req)
        if not self.script:
            return Err("unavailable", "스크립트 소진", retryable=False)
        item = self.script.pop(0)
        if isinstance(item, (Ok, Err)):
            return item
        text = item if isinstance(item, str) else json.dumps(item, ensure_ascii=False)
        return Ok(Completion(text=text, model=self.model, finish_reason="stop"))


# ---------------- 기본 응답기 (보고서 정규식 휴리스틱) ----------------

_DATE = re.compile(r"^(\d{4})\.(\d{2})\.(\d{2})\.\(.\)$")
_TIMELINE_TIME = re.compile(r"^-\s*(\d{1,2}:\d{2}(?::\d{2})?(?:\s*~\s*\d{1,2}:\d{2}(?::\d{2})?)?)\s*(.*)$")
_DECISION = re.compile(r"판단|결정|지시|철수|점검|인지|승인|재체결|재조임")
_TAG_RULES: list[tuple[str, str]] = [
    ("CAP", r"내부누설|시정조치|CAP"),
    ("비상조치", r"지속|비상조치|대응"),
    ("확인 수단", r"배수|해압|투시경|확인|감시|인지"),
    ("운전경험(OE) 활용", r"운전경험|해외"),
    ("절차 준수", r"작업관리|작업계획|절차|체결|오링"),
]
_LESSONS: dict[str, tuple[str, list[str]]] = {
    "확인 수단": ("작업 완료는 목표값을 먼저 정하고, 위치와 범위가 맞는 수단으로 확인해요", ["operator", "maintenance"]),
    "비상조치": ("예상과 다른 상황이 생기면 멈추고 비상조치계획을 그대로 따라요", ["maintenance", "operator", "other"]),
    "절차 준수": ("바뀐 작업 내용은 작업계획서에 반영하고 승인받은 뒤 진행해요", ["maintenance", "other"]),
    "CAP": ("결함을 알게 되면 CAP를 발행해 다음 작업자에게 남겨요", ["maintenance", "other", "operator"]),
    "운전경험(OE) 활용": ("비슷한 운전경험이 있는지 작업 전에 찾아보고 반영해요", ["other", "maintenance"]),
}


def _lines(src: dict[str, Any]) -> list[tuple[str, str]]:
    """(원문 줄, strip한 줄). 줄 끝 공백은 낱말 경계 판단에 쓴다."""
    return [(raw, raw.strip()) for raw in str(src.get("text", "")).splitlines()]


def _join(parts: list[tuple[str, str]]) -> str:
    """PDF 줄바꿈을 잇는다. 원래 줄 끝에 공백이 있었으면 띄어 쓰고, 없으면 낱말 중간이라 붙인다."""
    out = ""
    prev_space = False
    for raw, s in parts:
        if not s:
            continue
        if out and prev_space:
            out += " "
        out += s
        prev_space = raw != raw.rstrip()
    return re.sub(r"\s+", " ", out).strip()


def _cite(src: dict[str, Any]) -> dict[str, Any]:
    c: dict[str, Any] = {"document": src["document"], "page": src["page"]}
    if src.get("section"):
        c["section"] = src["section"]
    return c


def _tags(text: str) -> list[str]:
    tags = [tag for tag, pat in _TAG_RULES if re.search(pat, text)]
    return tags or ["기타"]


def _actor(text: str) -> str | None:
    if m := re.search(r"\(([^()]*?)(?:\s*→[^()]*)?\)\s*$", text):
        inner = m.group(1).strip()
        if re.fullmatch(r"[가-힣 ]{2,12}(조|원|장|팀|부)", inner):
            return inner
    if "운전원" in text:
        return "운전원"
    return None


def fake_structure_timeline(payload: dict[str, Any]) -> dict[str, Any]:
    sources = [s for s in payload.get("sources", []) if s.get("document") == "investigation"]
    timeline: list[dict[str, Any]] = []
    meta: dict[str, Any] = {"report_no": None, "reactor_type": None, "report_basis": None, "citations": []}
    active = done = False
    date: str | None = None
    cur: dict[str, Any] | None = None
    buf: list[tuple[str, str]] = []

    def flush() -> None:
        nonlocal cur, buf
        if cur is not None:
            cur["description"] = _join(buf) or cur["description"]
            cur["actor"] = _actor(cur["description"])
            cur["is_decision_point"] = bool(_DECISION.search(cur["description"]))
            timeline.append(cur)
        cur, buf = None, []

    for src in sources:
        flat = re.sub(r"\s*\n\s*", " ", str(src.get("text", "")))
        if meta["report_no"] is None and (m := re.search(r"보고서 번호\s*:\s*(\S+)", flat)):
            meta["report_no"] = m.group(1)
            meta["citations"].append(_cite(src))
        if meta["reactor_type"] is None and (m := re.search(r"원자로형\s*:\s*(.+?)\s+발전소출력", flat)):
            meta["reactor_type"] = m.group(1).strip()
        if meta["report_basis"] is None and (m := re.search(r"(별표\s*[\d.]+의\s*[가-힣]목)\s*“([^”]+)”", flat)):
            meta["report_basis"] = f"{m.group(1)}: {m.group(2).strip()}"
            meta["citations"].append(_cite(src))
        for raw, line in _lines(src):
            if done:
                break
            if not active:
                active = "사건 전개과정" in line or "사건 전개 과정" in line
                continue
            if re.match(r"^3\.\s", line):  # 다음 장(사건조사 결과)에서 타임라인 끝
                flush()
                active, done = False, True
                break
            if m := _DATE.match(line):
                flush()
                date = f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
                continue
            if (m := _TIMELINE_TIME.match(line)) and date:
                flush()
                label = re.sub(r"\s+", "", m.group(1))
                cur = {"seq": len(timeline) + 1, "date": date, "time_label": label, "actor": None,
                       "description": m.group(2).strip(), "is_decision_point": False, "citations": [_cite(src)]}
                buf = [(raw, m.group(2).strip())] if m.group(2).strip() else []
                continue
            if cur is None or not line or line.startswith(("※", "-", "⇒")):
                if line.startswith(("※", "-")) and cur is not None:
                    cur["_detail"] = True  # 세부 설명부터는 본문에 붙이지 않는다
                continue
            if not cur.get("_detail"):
                buf.append((raw, line))
    flush()
    for t in timeline:
        t.pop("_detail", None)
    if not meta["citations"] and sources:
        meta["citations"].append(_cite(sources[0]))
    return {"metadata": meta, "timeline": timeline}


def fake_structure_analysis(payload: dict[str, Any]) -> dict[str, Any]:
    sources = payload.get("sources", [])
    causes: list[dict[str, Any]] = []
    actions: list[dict[str, Any]] = []
    for src in sources:
        for _raw, line in _lines(src):
            if src["document"] == "investigation" and (m := re.match(r"^3\.2\.\d+\s+(.+)$", line)):
                causes.append({"level": "direct" if not causes else "contributing", "analyst": "operator",
                               "description": m.group(1).strip(), "cause_tags": _tags(m.group(1)),
                               "citations": [_cite(src)]})
            elif src["document"] == "grade" and (m := re.match(r"^\[(.+)\]$", line)):
                causes.append({"level": "root", "analyst": "kins", "description": m.group(1).strip(),
                               "cause_tags": _tags(m.group(1)), "citations": [_cite(src)]})
    # 재발방지대책: "단기"/"중장기" 표시 뒤 번호 목록 (번호가 이어지는 것만)
    term: str | None = None
    expected = 1
    active = False
    cur: dict[str, Any] | None = None
    buf: list[tuple[str, str]] = []

    def flush() -> None:
        nonlocal cur, buf
        if cur is not None:
            text = _join(buf)
            due = re.search(r"\((['’‘][^)]*|운영만료[^)]*)\)\s*$", text)
            cur["due_text"] = due.group(1).strip() if due else None
            cur["description"] = text[: due.start()].strip() if due else text
            actions.append(cur)
        cur, buf = None, []

    for src in (s for s in sources if s["document"] == "investigation"):
        for raw, line in _lines(src):
            if "재발방지대책" in line and re.match(r"^\d+\.\d+\s", line):
                active = True
                continue
            if not active:
                continue
            if re.match(r"^\d+\.\s", line):  # 다음 장(결론)
                flush()
                active = False
                break
            if "단기조치" in line or "중장기" in line:
                flush()
                term, expected = ("long" if "중장기" in line else "short"), 1
                continue
            if term and (m := re.match(r"^(\d+)\)\s*(.+)$", line)) and int(m.group(1)) == expected:
                flush()
                expected += 1
                cur = {"term": term, "description": "", "due_text": None, "citations": [_cite(src)]}
                buf = [(raw, m.group(2).strip())]
                continue
            if cur is not None:
                if not line or line.startswith(("-", "※", "○")) or re.match(r"^\d+\)", line):
                    flush()
                else:
                    buf.append((raw, line))
    flush()
    lessons: list[dict[str, Any]] = []
    for tag, (text, modes) in _LESSONS.items():
        related = [c for c in causes if tag in c["cause_tags"]]
        if related:
            lessons.append({"text": text, "cause_tags": [tag], "job_modes": modes,
                            "citations": [related[0]["citations"][0]]})
    if not lessons and causes:
        lessons.append({"text": "작업 전 위험을 함께 예측하고, 예상과 다르면 멈춰서 확인해요",
                        "cause_tags": causes[0]["cause_tags"], "job_modes": ["operator", "maintenance", "other"],
                        "citations": causes[0]["citations"]})
    return {"causes": causes, "actions": actions, "lessons": lessons}


_MODE_KEYWORDS = {
    "operator": r"운전원|수위|발전부|감시|점검|정지",
    "maintenance": r"볼트|필터|작업|결빙|배수|해압|덮개|재조립",
    "other": r".",
}
_MODE_NAME = {"operator": "운전원", "maintenance": "정비원", "other": "종사자"}


def fake_author_scenario(payload: dict[str, Any]) -> dict[str, Any]:
    mode = payload["job_mode"]
    st = payload["structured"]
    timeline = st["timeline"]
    by_seq = {t["seq"]: t for t in timeline}
    decisions = [t for t in timeline if t.get("is_decision_point") and t["seq"] > 1
                 and re.search(_MODE_KEYWORDS[mode], t["description"])][:4]
    if not decisions:
        decisions = [t for t in timeline if t["seq"] > 1][:3]
    causes = st.get("causes", [])
    scenes = []
    for i, d in enumerate(decisions):
        anchor = by_seq[d["seq"] - 1]
        known = [t for t in timeline if t["seq"] <= anchor["seq"]][-3:]
        clock = (anchor.get("time_label") or "").split("~")[-1] or anchor["date"][5:]
        cause = causes[i % len(causes)] if causes else None
        cites = [c for c in (d["citations"] + (cause["citations"] if cause else []))]
        sid = f"s{i + 1}"
        templates = [
            ("멈추고, 지금까지의 근거를 절차·작업계획서와 다시 대조한다", True),
            ("지금 정보로 충분하다고 보고 다음 단계로 진행한다", False),
            ("상황을 기록해 두고 다음 근무조에 넘긴다", False),
        ]
        k = i % 3  # 최선 선택지 위치를 장면마다 바꾼다
        templates = templates[k:] + templates[:k]
        choices = []
        for j, (label, best) in enumerate(templates):
            choices.append({
                "id": f"{sid}{'abc'[j]}",
                "label": label,
                "isBest": best,
                "outcomeText": f"실제 경과: {d.get('time_label') or d['date']} {d['description']}",
                "whyPlausible": "그 시점에 보이던 정보만으로는 이 판단도 자연스러워 보였어요.",
                "missedCues": f"놓치기 쉬운 단서: {cause['description']}" if cause else "확인 근거가 하나뿐이었어요.",
                "correctAction": "근거가 하나뿐이면 멈추고, 절차와 계획이 요구하는 방법으로 다시 확인해요.",
                "citations": cites,
                "evidence": [cause["description"]] if cause else [],
            })
        scenes.append({
            "id": sid, "seq": i + 1, "clockLabel": clock, "asOfSeq": anchor["seq"],
            "narrative": f"{anchor.get('time_label') or ''} {anchor['description']}".strip(),
            "visibleInfo": [f"{t.get('time_label') or t['date']} {t['description']}" for t in known],
            "question": "이 시점에서 가장 먼저 할 일은 무엇일까요?",
            "choices": choices,
        })
    lessons = [ls["text"] for ls in st.get("lessons", []) if mode in ls.get("job_modes", [])][:3]
    order = {"direct": 0, "contributing": 1, "root": 2}
    chain = [c["description"] for c in sorted(causes, key=lambda c: order[c["level"]])][:6]
    title = st.get("metadata", {}).get("title", payload.get("event", {}).get("title", "사건"))
    return {
        "title": f"{_MODE_NAME[mode]} 관점에서 다시 걷기: {title}",
        "summary": f"{_MODE_NAME[mode]} 관점에서 사건을 시간순으로 다시 걸어봅니다. 장면마다 그 시점에 알 수 있던 정보만 보여드려요.",
        "difficulty": 2,
        "causeChain": chain or ["원인 정보 없음"],
        "lessons": lessons or ["예상과 다르면 멈추고 확인해요"],
        "scenes": scenes,
    }


def fake_author_outline(payload: dict[str, Any]) -> dict[str, Any]:
    """2단계 작성 ①: 장면 뼈대 (선택지 없음)."""
    full = fake_author_scenario(payload)
    return {**full, "scenes": [{k: v for k, v in s.items() if k != "choices"} for s in full["scenes"]]}


def fake_author_scene(payload: dict[str, Any]) -> dict[str, Any]:
    """2단계 작성 ②: 장면 하나의 선택지."""
    scene = next(s for s in fake_author_scenario(payload)["scenes"] if s["asOfSeq"] == payload["scene"]["asOfSeq"])
    return {"choices": scene["choices"]}


def fake_evaluate(payload: dict[str, Any]) -> dict[str, Any]:
    rubric: dict[str, Any] = payload.get("rubric", {})
    return {
        "scores": {k: int(v.get("min", 4)) if isinstance(v, dict) else 4 for k, v in rubric.items()},
        "feedback": "가짜 평가기: 규칙 검사를 통과한 초안을 통과선 점수로 처리했습니다 (실제 평가 아님).",
        "issues": [],
    }


def fake_refine(payload: dict[str, Any]) -> Any:
    return payload.get("draft", {})


def fake_figure_caption(payload: dict[str, Any]) -> dict[str, Any]:
    """그림 캡션(T2.10) 가짜 응답: 그림을 보지 않고 쪽 번호와 OCR 첫 줄만 옮긴다. 결정적."""
    first = next((ln.strip() for ln in str(payload.get("ocr_text") or "").splitlines() if ln.strip()), "")
    page = payload.get("page")
    where = f"보고서 {page}쪽 그림" if page else "보고서 그림"
    caption = f"{where}: {first[:30]}" if first else where
    return {"caption": caption, "alt": f"{where}. 글자: {first[:60]}" if first else f"{where}. 읽을 수 있는 글자 없음"}


DEFAULT_RESPONDERS: dict[str, Responder] = {
    "figure_caption": fake_figure_caption,
    "structure_timeline": fake_structure_timeline,
    "structure_analysis": fake_structure_analysis,
    "author_outline": fake_author_outline,
    "author_scene": fake_author_scene,
    "evaluate": fake_evaluate,
    "refine_structure": fake_refine,
    "refine_scenario": fake_refine,
    "refine_scene": lambda payload: {"scene": payload.get("scene", {})},
    "refine_summary": lambda payload: payload.get("summary_fields", {}),
}
