"""T2.9 author: 직무 모드별 시나리오 → 장면 → 선택지·해설 초안 (03_PRD F-SIM-01~08).

초안(AuthorDraft)은 장면마다 as_of_seq(그 장면이 보여 주는 타임라인 시점)를 가진다.
검수루프 규칙이 이 값으로 미래 정보 누출을 검사하고, 앱 내보내기 때는 빼서 별도 파일로 둔다.
"""
from __future__ import annotations

from collections.abc import Callable
from typing import Any

from .ai.router import Routed, Router
from .grounding import PageIndex, budget_sources
from .normalize import schema_brief
from .prompt_loader import build_request
from .provenance import collect_citations
from .qa.rules import MAX_SCENES, MIN_SCENES, scene_limits
from .schemas import AppScenario, AuthorDraft, SceneAnchor

# 작성 입력에 넣는 원문 분량 (월성2 기준 구조화 인용 쪽 전체 ≈ 2.5만 자)
AUTHOR_SOURCE_BUDGET = 32000
# 장면 수가 모자랄 때 다시 묻는 횟수 (넘으면 마지막 응답을 받아 검수루프에 맡긴다)
AUTHOR_RETRIES = 2
SCENARIO_RULES = ("추가 규칙: 장면마다 choices 2~4개, isBest=true 정확히 1개, lessons 정확히 3개, "
                  "모든 선택지 citations에 page 필수, evidence는 인용 쪽 원문을 글자 그대로 옮긴 짧은 구절 1~2개.")


def scenario_schema() -> str:
    return schema_brief(AuthorDraft) + "\n" + SCENARIO_RULES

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


def author_sources(structured: dict[str, Any], index: PageIndex, budget: int = AUTHOR_SOURCE_BUDGET) -> list[dict[str, Any]]:
    """구조화 자료가 인용한 쪽의 원문 (작성자가 인용할 수 있는 쪽 = 이 목록)."""
    return budget_sources(index, collect_citations(structured_for_author(structured)), budget)


def generate_scenario(router: Router, job_mode: str, structured: dict[str, Any], event: dict[str, Any],
                      index: PageIndex | None = None) -> tuple[dict[str, Any], Routed, dict[str, str]]:
    payload: dict[str, Any] = {
        "job_mode": job_mode,
        "job_mode_guide": JOB_MODE_GUIDE[job_mode],
        "event": event,
        "output_schema": scenario_schema(),
        "structured": structured_for_author(structured),
        "scene_limits": scene_limits(structured.get("timeline") or []),
        "decision_points": decision_points(structured.get("timeline") or []),
    }
    if index is not None:
        payload["sources"] = author_sources(structured, index)
    req, versions = build_request("author_scenario", payload)
    draft, routed = router.generate_json("generate", req, validate=require_scene_count({"n": 0}))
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


def count_scenes(data: Any) -> int:
    """응답의 장면 수. 모델이 scenes 밖 최상위 키로 쓴 장면도 센다 (정규화가 scenes로 옮겨 준다)."""
    if not isinstance(data, dict):
        return 0
    scenes = data.get("scenes")
    stray = [k for k, v in data.items() if isinstance(v, dict) and "choices" in v and "narrative" in v]
    return (len(scenes) if isinstance(scenes, list) else 0) + len(stray)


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
