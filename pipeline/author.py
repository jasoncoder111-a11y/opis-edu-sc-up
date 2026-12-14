"""T2.9 author: 직무 모드별 시나리오 → 장면 → 선택지·해설 초안 (03_PRD F-SIM-01~08).

2단계로 쓴다: ① 장면 뼈대(author_outline) → ② 장면마다 선택지·해설(author_scene).

초안(AuthorDraft)은 장면마다 as_of_seq(그 장면이 보여 주는 타임라인 시점)를 가진다.
검수루프 규칙이 이 값으로 미래 정보 누출을 검사하고, 앱 내보내기 때는 빼서 별도 파일로 둔다.
"""
from __future__ import annotations

from collections.abc import Callable
from typing import Any

from .ai.router import AllProfilesFailed, Routed, Router
from .grounding import PageIndex, budget_sources
from .normalize import schema_brief
from .prompt_loader import build_request
from .provenance import collect_citations
from .qa.rules import MAX_SCENES, MIN_SCENES, scene_limits
from .schemas import AppScenario, AuthorDraft, DraftChoice, SceneAnchor

# 작성 입력에 넣는 원문 분량 (월성2 기준 구조화 인용 쪽 전체 ≈ 2.5만 자)
AUTHOR_SOURCE_BUDGET = 32000
# 장면 수가 모자랄 때 다시 묻는 횟수 (넘으면 마지막 응답을 받아 검수루프에 맡긴다)
AUTHOR_RETRIES = 2
SCENARIO_RULES = ("추가 규칙: 장면마다 choices 2~4개, isBest=true 정확히 1개, lessons 정확히 3개, "
                  "모든 선택지 citations에 page 필수, evidence는 인용 쪽 원문을 글자 그대로 옮긴 짧은 구절 1~2개.")


def scenario_schema() -> str:
    return schema_brief(AuthorDraft) + "\n" + SCENARIO_RULES


def choices_schema() -> str:
    """장면 하나의 선택지 응답 형식 (2단계 작성의 ②)."""
    return "{choices: [DraftChoice] 2~4개}\n" + schema_brief(DraftChoice) + "\n" + SCENARIO_RULES

JOB_MODE_GUIDE = {
    "operator": "운전원(교대근무, 주제어실). 경보·운전변수(수위·온도·압력) 변화를 언제 어떻게 알아챘는지, "
    "이상 징후 조기 인지, 대응 절차, 보고·지시 판단 중심.",
    "maintenance": "정비원(현장 작업). 작업계획서·중요작업전회의(HPJB), 작업 전 위험 예측, 변경관리, "
    "작업 완료 확인 수단, 비상조치계획 이행 판단 중심.",
    "other": "기타 종사자(방사선·관리자·신입). 사건 전체 흐름과 조직 요인(CAP, 운전경험 활용, 절차 준수 문화), "
    "교훈 중심. 세부 기기 조작보다 판단과 보고 흐름.",
}


def structured_for_author(structured: dict[str, Any]) -> dict[str, Any]:
    keys = ("metadata", "timeline", "causes", "actions", "lessons")
    return {k: structured.get(k) for k in keys}


def post_investigation_findings(structured: dict[str, Any]) -> list[str]:
    """사후 조사로 밝혀진 것(원인 분석). 장면·선택지 label·missedCues에 쓰면 사후편향이다.

    structured.causes 안에 섞어 두기만 하니 모델이 missedCues에 '설치 위치 부적합', '밸브 내부누설'을
    당시 단서처럼 썼다 (run 49199954589 hindsight 2점). 금지 목록으로 따로 보여 준다."""
    return [str(c.get("description"))[:120] for c in structured.get("causes") or []
            if isinstance(c, dict) and c.get("description")]


def author_sources(structured: dict[str, Any], index: PageIndex, budget: int = AUTHOR_SOURCE_BUDGET) -> list[dict[str, Any]]:
    """구조화 자료가 인용한 쪽의 원문 (작성자가 인용할 수 있는 쪽 = 이 목록)."""
    return budget_sources(index, collect_citations(structured_for_author(structured)), budget)


def generate_scenario(router: Router, job_mode: str, structured: dict[str, Any], event: dict[str, Any],
                      index: PageIndex | None = None,
                      reviewer_notes: list[str] | None = None) -> tuple[dict[str, Any], list[Routed], dict[str, str]]:
    """2단계 작성: ① 장면 뼈대(3~5개) → ② 장면마다 따로 선택지·해설.

    한 번에 전부 쓰게 하면 모델이 장면 1개만 쓰고 스스로 끝냈다 (finish_reason=stop, 응답 잘림 아님).
    장면 수는 출력이 짧은 ①에서 정하고, 긴 출력(선택지·해설)은 장면 하나 분량으로 나눈다."""
    timeline = structured.get("timeline") or []
    base: dict[str, Any] = {
        "job_mode": job_mode,
        "job_mode_guide": JOB_MODE_GUIDE[job_mode],
        "event": event,
        "structured": structured_for_author(structured),
        "post_investigation_findings": post_investigation_findings(structured),
    }
    if index is not None:
        base["sources"] = author_sources(structured, index)
    if reviewer_notes:  # 사람 검수 반려 사유 (있을 때만 넣는다: 없으면 프롬프트·응답 캐시가 그대로다)
        base["reviewer_notes"] = list(reviewer_notes)

    req, versions = build_request("author_outline", {
        **base, "scene_limits": scene_limits(timeline), "decision_points": decision_points(timeline)})
    draft, first = router.generate_json("generate", req, validate=require_scene_count({"n": 0}))
    routed = [first]
    skeletons = outline_scenes(draft)
    for key in [k for k, v in draft.items() if k != "scenes" and _is_scene(v)]:
        del draft[key]  # scenes 밖 최상위 키로 쓴 장면은 outline_scenes가 이미 모았다

    scenes: list[dict[str, Any]] = []
    best_labels: list[str] = []
    failures: list[str] = []
    for sk in skeletons:
        sid = f"s{len(scenes) + 1}"
        scene = {**{k: v for k, v in sk.items() if k != "choices"}, "id": sid, "seq": len(scenes) + 1}
        k = scene.get("asOfSeq")
        req, v = build_request("author_scene", {
            **base,
            "output_schema": choices_schema(),
            "scene": dict(scene),
            "scene_limits": scene_limits(timeline, [k] if isinstance(k, int) else []),
            "other_scenes": [{f: o.get(f) for f in ("asOfSeq", "clockLabel", "question")} for o in skeletons if o is not sk],
            "taken_best_labels": list(best_labels),
        })
        versions.update(v)
        try:
            data, r = router.generate_json("generate", req, validate=require_choices({"n": 0}))
        except AllProfilesFailed as e:  # 한 장면이 실패해도 남은 장면은 살린다 (모자라면 규칙 검사가 지적한다)
            failures += e.errors
            continue
        routed.append(r)
        scene["choices"] = [{**c, "id": f"{sid}{'abcd'[j]}"} for j, c in enumerate(scene_choices(data)[:4])]
        best_labels += [str(c.get("label")) for c in scene["choices"] if c.get("isBest") is True]
        scenes.append(scene)
    if not scenes:
        raise AllProfilesFailed("generate", failures or ["장면 뼈대가 없습니다"])
    draft["scenes"] = scenes
    return draft, routed, versions


# 작성 입력에 넣는 장면 후보 개수 상한 (월성2 = 12개)
MAX_DECISION_POINTS = 12


def decision_points(timeline: list[dict[str, Any]], limit: int = MAX_DECISION_POINTS) -> list[dict[str, Any]]:
    """장면 후보: 타임라인의 의사결정 지점만 추린 짧은 목록.

    타임라인 30건 안에 섞어 두면 모델이 장면을 한두 개만 고르고 끝내서, 고를 거리를 따로 보여 준다."""
    out = []
    for t in timeline:
        if not t.get("is_decision_point"):
            continue
        when = f"{t.get('date') or ''} {t.get('time_label') or ''}".strip()
        out.append({"seq": t.get("seq"), "when": when, "what": (t.get("description") or "")[:120],
                    "actor": t.get("actor")})
        if len(out) >= limit:
            break
    return out


def _is_scene(v: Any) -> bool:
    return isinstance(v, dict) and "narrative" in v and ("question" in v or "choices" in v)


def outline_scenes(data: Any) -> list[dict[str, Any]]:
    """응답의 장면들을 시점(asOfSeq) 순으로. 모델이 scenes 밖 최상위 키로 쓴 장면도 모은다."""
    if not isinstance(data, dict):
        return []
    inside = data.get("scenes")
    scenes = [s for s in inside if isinstance(s, dict)] if isinstance(inside, list) else []
    scenes += [v for k, v in data.items() if k != "scenes" and _is_scene(v)]
    return sorted(scenes, key=lambda s: s["asOfSeq"] if isinstance(s.get("asOfSeq"), int) else 10**6)


def count_scenes(data: Any) -> int:
    return len(outline_scenes(data))


def scene_choices(data: Any) -> list[dict[str, Any]]:
    """장면 응답의 선택지. 모델이 장면째로 감싸 보낸 경우(scenes[0].choices)도 받는다."""
    if not isinstance(data, dict):
        return []
    choices = data.get("choices")
    if not isinstance(choices, list) and isinstance(data.get("scenes"), list) and data["scenes"]:
        first = data["scenes"][0]
        choices = first.get("choices") if isinstance(first, dict) else None
    return [c for c in choices if isinstance(c, dict)] if isinstance(choices, list) else []


def require_choices(tries: dict[str, int], retries: int = AUTHOR_RETRIES) -> Callable[[Any], Any]:
    """선택지 2~4개·최선 1개가 아니면 다시 요청한다. retries번 뒤에는 마지막 응답을 받아 검수루프에 맡긴다."""
    def check(data: Any) -> Any:
        tries["n"] += 1
        choices = scene_choices(data)
        best = sum(c.get("isBest") is True for c in choices)
        if (2 <= len(choices) <= 4 and best == 1) or tries["n"] > retries:
            return data
        raise ValueError(f"choices가 {len(choices)}개, isBest=true가 {best}개입니다."
                         " 이 장면의 choices 2~4개(isBest=true 정확히 1개)를 모두 출력하세요.")

    return check


def require_scene_count(tries: dict[str, int], retries: int = AUTHOR_RETRIES) -> Callable[[Any], Any]:
    """장면 수가 모자라면 ValueError → 라우터가 그 내용을 붙여 다시 요청한다 (프롬프트 지시만으로는 안 지켜졌다).

    retries번 다시 물어도 그대로면 마지막 응답을 받아들인다. 장면 수 부족은 규칙 검사에 다시 걸려
    검수루프가 한 번 더 고치게 두는 편이, 그 직무를 통째로 버리는 것보다 낫다."""
    def check(data: Any) -> Any:
        tries["n"] += 1
        n = count_scenes(data)
        if MIN_SCENES <= n <= MAX_SCENES or tries["n"] > retries:
            return data
        raise ValueError(
            f"scenes가 {n}개입니다. `decision_points`에서 이 직무가 판단할 수 있는 지점을 더 골라"
            f" {MIN_SCENES}~{MAX_SCENES}개 장면을 (기존 장면까지 모두) 출력하세요."
        )

    return check


def scenario_id(event_id: str, job_mode: str) -> str:
    return f"{event_id}-{job_mode}"


def scenario_evidence(draft: AuthorDraft) -> dict[str, list[str]]:
    """선택지 id → 인용 쪽 원문 발췌. 앱 Scenario에서는 빠지므로 사이드카(<mode>.evidence.json)로 남겨 검수 화면에 보인다."""
    return {c.id: list(c.evidence) for s in draft.scenes for c in s.choices if c.evidence}


def export_scenario(draft: AuthorDraft, event_id: str, job_mode: str, qa_status: str) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """초안 → 앱 Scenario(JSON, camelCase) + 장면 시점 앵커. 모든 생성물은 status=draft로 시작한다."""
    scenes = [s.model_dump(exclude={"as_of_seq": True, "choices": {"__all__": {"evidence"}}}) for s in draft.scenes]
    app = AppScenario.model_validate({
        "id": scenario_id(event_id, job_mode),
        "event_id": event_id,
        "job_mode": job_mode,
        "title": draft.title,
        "summary": draft.summary,
        "difficulty": draft.difficulty,
        "status": "draft",
        "qa_status": qa_status,
        "is_sample": False,
        "cause_chain": draft.cause_chain,
        "lessons": draft.lessons,
        "scenes": scenes,
    })
    anchors = [SceneAnchor(scene_id=s.id, as_of_seq=s.as_of_seq).model_dump() for s in draft.scenes]
    return app.model_dump(by_alias=True, exclude_none=True), anchors
