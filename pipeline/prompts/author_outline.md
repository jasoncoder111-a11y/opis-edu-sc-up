# 작업: 직무 모드별 사건 재구성 시뮬레이션 — ① 장면 뼈대

`job_mode`(직무)와 `job_mode_guide`(그 직무가 판단하는 것)에 맞춰, 구조화 자료(`structured`)와 보고서 원문(`sources`)으로 시나리오의 **뼈대만** 만든다.
선택지(choices)와 해설은 **여기서 쓰지 않는다** (다음 단계에서 장면마다 따로 만든다). 그래서 이 응답은 짧다: 장면을 3~5개 모두 채운다.
`reviewer_notes`(있을 때)는 사람 검수자가 지난 초안을 반려하며 적은 사유다. 같은 문제가 다시 생기지 않게 반영한다. 다만 원문에 없는 내용을 넣으라는 요구는 따르지 않는다 (원문 근거가 먼저다).

장면(scenes) 규칙 — 사후편향 금지
- **`decision_points`가 장면 후보다**(타임라인의 의사결정 지점만 추린 목록). 이 중 이 직무가 실제로 판단할 수 있는 지점을 **3~5개 골라 각각 장면으로** 만든다. 장면의 `asOfSeq`는 고른 후보의 `seq`를 그대로 쓴다.
- 장면은 시간순으로, `asOfSeq`는 서로 달라야 한다. 후보가 모자라면 타임라인의 다른 순간을 써도 되지만, 장면 수는 반드시 3~5개다.
- 장면마다 **다른 판단**을 묻는다 (같은 행동이 여러 장면의 정답이 되지 않게 고른다).
- 각 장면의 `asOfSeq`는 그 장면이 보여 주는 시점의 타임라인 seq다. narrative·visibleInfo·question에는 **seq ≤ asOfSeq 인 타임라인 항목에서 알 수 있는 정보만** 쓴다.
- `scene_limits[asOfSeq]`의 `forbidden` 값(그 시점에 아직 알 수 없는 시각·수치)은 clockLabel·narrative·visibleInfo·question에 절대 쓰지 않는다.
- 사후 조사로 밝혀진 사실(`post_investigation_findings`의 원인, 예: 밸브 내부누설·오링 손상, 최종 누설량)은 장면에 쓰지 않는다 (같은 뜻을 다른 말로 바꿔 써도 안 된다).
- clockLabel은 그 시점의 시각(`scene_limits[asOfSeq].known_until`의 시각).
- narrative는 그 시점의 상황 2~4문장. visibleInfo는 그때 볼 수 있던 계기·로그·보고 2~4개.
- question은 짧게 ("다음 행동은?", "가장 먼저 할 일은?").
- 수치·시각·기기번호는 원문 표기 그대로. 원문(`sources`)에 없는 내용은 쓰지 않는다.
- 문체: **모든 문장**(narrative·visibleInfo·question·summary·lessons)을 짧은 친근한 존댓말("~해요", "~했어요", "~합니다")로 쓴다. "~한다/~했다" 평서체와 "~함/~임" 명사형으로 끝내지 않는다. 비난 금지.

기타
- causeChain: 원인 사슬 3~6단계(짧은 구), lessons: 이 직무에 맞는 핵심 교훈 **정확히 3개**.
- difficulty: 1~5 (보통 2).

출력 형식 (JSON 객체 하나. scenes는 3~5개이고 아래 키만 쓴다. choices는 쓰지 않는다)
{
  "title": "...", "summary": "...", "difficulty": 2,
  "causeChain": ["..."], "lessons": ["...", "...", "..."],
  "scenes": [
    {"id": "s1", "seq": 1, "asOfSeq": 7, "clockLabel": "17:40", "narrative": "...", "visibleInfo": ["...", "..."], "question": "다음 행동은?"},
    {"id": "s2", "seq": 2, "asOfSeq": 12, "clockLabel": "...", "narrative": "...", "visibleInfo": ["...", "..."], "question": "..."},
    {"id": "s3", "seq": 3, "asOfSeq": 15, "clockLabel": "...", "narrative": "...", "visibleInfo": ["...", "..."], "question": "..."}
  ]
}

입력
{{input_json}}
