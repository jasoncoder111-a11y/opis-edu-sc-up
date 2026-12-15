"""파이프라인 데이터 스키마 (pydantic).

- 파싱 결과(ParsedEvent), 구조화 결과(StructuredEvent, 04_TRD 4절 snake_case),
- 앱 시나리오(AppScenario, src/domain/scenario.ts와 같은 camelCase 모양),
- 검수루프 기록(QaRun, 04_TRD 6-1)과 출처(Provenance, 04_TRD 2-2).
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

DocKind = Literal["investigation", "grade"]
JobMode = Literal["operator", "maintenance", "other"]
ContentStatus = Literal["draft", "review", "published"]
QaStatus = Literal["pending", "passed", "needs_attention"]

# 원인유형 태그 = 배지 원인유형(03_PRD F-GAM-02) + 기타
CauseTag = Literal["절차 준수", "운전경험(OE) 활용", "비상조치", "확인 수단", "CAP", "기타"]

# 시각: HH:MM 또는 HH:MM:SS (OPIS 원문이 초까지 적는 경우), 범위는 양쪽 각각 초 선택
TIME_LABEL = r"^\d{1,2}:\d{2}(:\d{2})?(~\d{1,2}:\d{2}(:\d{2})?)?$"


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---------- parse (T2.3) ----------


class Page(Strict):
    page: int = Field(ge=1)  # PDF 물리 쪽 번호(1부터). 인용은 이 번호를 쓴다
    label: str | None = None  # 본문에 인쇄된 쪽 표기("- 3 -" → "3")
    text: str


class Section(Strict):
    number: str  # "2.2", "I", "붙임 1", 표지·요약은 "0"
    title: str
    start_page: int
    end_page: int


class ParsedDocument(Strict):
    kind: DocKind
    file: str  # 저장소 기준 상대 경로
    sha256: str
    page_count: int
    pages: list[Page]
    sections: list[Section]

    def sections_on(self, page: int) -> list[Section]:
        return [s for s in self.sections if s.start_page <= page <= s.end_page]


class ParsedEvent(Strict):
    event_id: str
    documents: list[ParsedDocument]

    def doc(self, kind: str) -> ParsedDocument | None:
        return next((d for d in self.documents if d.kind == kind), None)

    def page_text(self, kind: str, page: int) -> str | None:
        d = self.doc(kind)
        if d is None or not 1 <= page <= d.page_count:
            return None
        return d.pages[page - 1].text


# ---------- structure (T2.8) ----------


class Citation(Strict):
    document: DocKind
    page: int = Field(ge=1)
    section: str | None = None


class Cited(Strict):
    citations: list[Citation] = Field(min_length=1)


class EventMetadata(Cited):
    event_id: str
    title: str
    unit: str
    event_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    event_time: str | None = None
    reactor_type: str | None = None
    report_no: str | None = None
    ines_grade: int | None = None
    safety_culture_upgrade: bool
    agenda_no: str | None = None
    report_basis: str | None = None


class TimelineItem(Cited):
    seq: int = Field(ge=1)
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    time_label: str | None = Field(default=None, pattern=TIME_LABEL)
    actor: str | None = None
    description: str = Field(min_length=1)
    is_decision_point: bool = False


class Cause(Cited):
    level: Literal["direct", "contributing", "root"]
    analyst: Literal["operator", "kins"]  # 원전운영자 분석 / KINS 판단
    description: str = Field(min_length=1)
    cause_tags: list[CauseTag] = Field(min_length=1)


class Action(Cited):
    term: Literal["short", "long"]
    description: str = Field(min_length=1)
    due_text: str | None = None


class Lesson(Cited):
    text: str = Field(min_length=1)
    cause_tags: list[CauseTag] = Field(min_length=1)
    job_modes: list[JobMode] = Field(min_length=1)


class StructuredEvent(Strict):
    event_id: str
    status: ContentStatus = "draft"
    qa_status: QaStatus = "pending"
    qa_iterations: int = 0
    metadata: EventMetadata
    timeline: list[TimelineItem] = Field(min_length=1)
    causes: list[Cause] = Field(min_length=1)
    actions: list[Action] = Field(default_factory=list)
    lessons: list[Lesson] = Field(min_length=1)


# ---------- author (T2.9): 앱 Scenario 모양 (src/domain/scenario.ts) ----------


class AppModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class AppCitation(AppModel):
    document: DocKind
    section: str | None = None
    page: int | None = None


class AppChoice(AppModel):
    id: str
    label: str
    is_best: bool
    outcome_text: str
    why_plausible: str
    missed_cues: str
    correct_action: str
    citations: list[AppCitation]


class AppScene(AppModel):
    id: str
    seq: int
    clock_label: str
    narrative: str
    visible_info: list[str]
    question: str
    choices: list[AppChoice]


class AppScenario(AppModel):
    id: str
    event_id: str
    job_mode: JobMode
    title: str
    summary: str
    difficulty: int
    status: ContentStatus
    qa_status: QaStatus
    is_sample: bool
    cause_chain: list[str]
    lessons: list[str]
    scenes: list[AppScene]


class DraftChoice(AppChoice):
    """생성 초안의 선택지. evidence = 인용 쪽 원문 그대로 발췌(근거 대조용). 앱 내보내기 때 뺀다."""

    evidence: list[str] = Field(default_factory=list, max_length=3)


class DraftScene(AppScene):
    """생성 초안의 장면. as_of_seq = 이 장면이 보여 주는 시점(타임라인 seq). 앱 내보내기 때 뺀다."""

    as_of_seq: int = Field(ge=1)
    choices: list[DraftChoice]  # type: ignore[assignment]


class AuthorDraft(AppModel):
    """author 단계가 만드는 초안 (id·상태 같은 고정 필드는 파이프라인이 채운다)."""

    title: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    difficulty: int = Field(ge=1, le=5)
    cause_chain: list[str] = Field(min_length=1)
    lessons: list[str] = Field(min_length=1, max_length=3)
    scenes: list[DraftScene] = Field(min_length=1)


class SceneAnchor(Strict):
    scene_id: str
    as_of_seq: int


# ---------- qa (T2.11) · provenance (T2.12) ----------


class Evaluation(Strict):
    scores: dict[str, int]
    feedback: str = ""
    issues: list[str] = Field(default_factory=list)


class QaRun(Strict):
    target_type: str
    target_id: str
    iteration: int
    generator_profile: str | None
    generator_model: str | None
    evaluator_profile: str | None = None
    evaluator_model: str | None = None
    rule_problems: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)  # 평가를 막지 않는 자동 검사 경고
    normalized: list[str] = Field(default_factory=list)  # 이 회차 전에 적용한 결정적 보정 기록
    scores: dict[str, int] | None = None
    feedback: str | None = None
    passed: bool
    created_at: str


class SourceRef(Strict):
    document: DocKind
    page: int


class Provenance(Strict):
    target_type: str
    target_id: str
    model: str | None
    profile: str | None
    purpose: str
    models_used: list[str]
    source_refs: list[SourceRef]
    prompt_version: dict[str, str]
    generated_at: str
    qa_iterations: int
    qa_scores: dict[str, int] | None
    qa_status: QaStatus
    status: ContentStatus = "draft"
    review_status: str | None = None
    reviewed_by_role: str | None = None
