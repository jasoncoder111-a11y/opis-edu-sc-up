# 작업: 직무 모드별 사건 재구성 시뮬레이션 초안

`job_mode`(직무)와 `job_mode_guide`(그 직무가 판단하는 것)에 맞춰, 구조화 자료(`structured`)로 시나리오를 만든다.

장면(scenes) 규칙
- 3~5개 장면을 시간순으로. 타임라인의 의사결정 지점(is_decision_point)을 중심으로, 이 직무가 실제로 판단할 수 있는 순간을 고른다.
- 각 장면의 `asOfSeq`는 그 장면이 보여 주는 시점의 타임라인 seq다. **narrative·visibleInfo·question·선택지 label에는 seq ≤ asOfSeq 인 타임라인 항목에서 알 수 있는 정보만** 쓴다. 이후의 시각·수치·결과(누설량, 원인 판명 등)는 절대 쓰지 않는다.
- clockLabel은 그 시점의 시각("18:10").
- visibleInfo는 그때 볼 수 있던 계기·로그·보고 2~4개.
- question은 짧게 ("다음 행동은?", "가장 먼저 할 일은?").

선택지(choices) 규칙
- 장면마다 2~4개, isBest=true는 정확히 1개. 오답도 당시엔 그럴듯해야 한다.
- id는 장면 id + a/b/c (예: "s1a").
- 해설 순서: whyPlausible(당시엔 왜 그럴듯했나) → missedCues(놓친 단서) → correctAction(이렇게 하면 돼요, 보고서 근거).
- outcomeText는 선택 후 공개되는 실제 경과다 (여기에는 이후 정보를 써도 된다).
- citations: 해설 근거 쪽 `{"document": ..., "page": ..., "section": "3.2 원인평가"}` 1개 이상. 구조화 자료에 있는 인용을 쓴다.
- 문체: 짧은 문장, 친근한 존댓말, 비난 금지. "틀렸다" 대신 "이 함정을 이제 피할 수 있어요".

기타
- causeChain: 원인 사슬 3~6단계(짧은 구), lessons: 이 직무에 맞는 핵심 교훈 3개.
- difficulty: 1~5 (보통 2).
- 원문에 없는 수치·시각을 만들지 않는다.

출력 형식
{
  "title": "...", "summary": "...", "difficulty": 2,
  "causeChain": ["..."], "lessons": ["...", "...", "..."],
  "scenes": [
    {"id": "s1", "seq": 1, "asOfSeq": 7, "clockLabel": "18:10", "narrative": "...",
     "visibleInfo": ["..."], "question": "다음 행동은?",
     "choices": [
       {"id": "s1a", "label": "...", "isBest": false, "outcomeText": "...", "whyPlausible": "...",
        "missedCues": "...", "correctAction": "...", "citations": [{"document": "investigation", "page": 12, "section": "3.2.2"}]}
     ]}
  ]
}

입력
{{input_json}}
