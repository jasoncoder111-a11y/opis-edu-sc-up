# 작업: 직무 모드별 사건 재구성 시뮬레이션 초안

`job_mode`(직무)와 `job_mode_guide`(그 직무가 판단하는 것)에 맞춰, 구조화 자료(`structured`)와 보고서 원문(`sources`)으로 시나리오를 만든다.
`output_schema`의 키·개수만 쓴다.

근거 규칙 (가장 중요)
- `sources`는 인용할 수 있는 쪽의 원문이다. 모든 선택지의 citations는 이 쪽들 중 **해설(whyPlausible·missedCues·correctAction)과 outcomeText 내용이 실제로 적힌 쪽**이다. page는 필수.
- 선택지마다 `evidence`에 해설의 근거가 되는 원문 구절 1~2개를 **인용한 쪽에서 글자 그대로** 옮긴다 (각 10~60자). 해설은 이 구절에서 벗어나지 않게 쓴다.
- 원문에 없는 내용은 쓰지 않는다. 일반적인 비상절차·보고 규정·설비 상식처럼 그럴듯해도 `sources`에 없으면 쓰지 않는다.
- 수치·시각·기기번호는 원문 표기 그대로.

장면(scenes) 규칙 — 사후편향 금지
- **`decision_points`가 장면 후보다**(타임라인의 의사결정 지점만 추린 목록). 이 중 이 직무가 실제로 판단할 수 있는 지점을 **3~5개 골라 각각 장면으로** 만든다. 장면의 `asOfSeq`는 고른 후보의 `seq`를 그대로 쓴다.
- 장면은 시간순으로. 후보가 모자라면 타임라인의 다른 순간을 써도 되지만, 장면 수는 반드시 3~5개다.
- 각 장면의 `asOfSeq`는 그 장면이 보여 주는 시점의 타임라인 seq다. narrative·visibleInfo·question·선택지 label에는 **seq ≤ asOfSeq 인 타임라인 항목에서 알 수 있는 정보만** 쓴다.
- `scene_limits[asOfSeq]`의 `forbidden` 값(그 시점에 아직 알 수 없는 시각·수치)은 clockLabel·narrative·visibleInfo·question·선택지 label·missedCues에 절대 쓰지 않는다.
- 사후 조사로 밝혀진 사실(causes에 있는 원인, 예: 밸브 내부누설·오링 손상, 최종 누설량)은 장면과 선택지 label에 쓰지 않는다. 선택 후 공개되는 outcomeText와 해설에서만 쓴다.
- clockLabel은 그 시점의 시각(`scene_limits[asOfSeq].known_until`의 시각).
- visibleInfo는 그때 볼 수 있던 계기·로그·보고 2~4개.
- question은 짧게 ("다음 행동은?", "가장 먼저 할 일은?").

선택지(choices) 규칙
- **모든 직무(기타 포함), 모든 장면에 2~4개**, isBest=true는 정확히 1개.
- 선택지는 그 시점에 실제로 할 수 있는 서로 다른 행동이다. 오답끼리 뜻이 겹치지 않게 하고, 오답도 당시엔 그럴듯해야 한다.
- 장면마다 다른 판단을 묻는다. 여러 장면의 정답 label이 같으면 안 된다.
- id는 장면 id + a/b/c (예: "s1a").
- 해설 순서: whyPlausible(당시엔 왜 그럴듯했나) → missedCues(놓친 단서: **그 시점에 이미 보였던 것만**, 이후 경과·수치 금지) → correctAction(이렇게 하면 돼요, 보고서 근거).
- outcomeText는 선택 후 공개되는 실제 경과다 (여기에는 이후 정보를 써도 된다).
- 문체: 짧은 문장, 친근한 존댓말, 비난 금지. "틀렸다" 대신 "이 함정을 이제 피할 수 있어요".

기타
- causeChain: 원인 사슬 3~6단계(짧은 구), lessons: 이 직무에 맞는 핵심 교훈 **정확히 3개**.
- difficulty: 1~5 (보통 2).

출력 형식 (scenes는 3~5개, 선택지는 장면마다 2~4개. 아래는 장면 3개·선택지 3개 예시이고 s2·s3의 선택지는 s1처럼 모두 채운다)
{
  "title": "...", "summary": "...", "difficulty": 2,
  "causeChain": ["..."], "lessons": ["...", "...", "..."],
  "scenes": [
    {"id": "s1", "seq": 1, "asOfSeq": 7, "clockLabel": "17:40", "narrative": "...",
     "visibleInfo": ["...", "..."], "question": "다음 행동은?",
     "choices": [
       {"id": "s1a", "label": "(행동 A)", "isBest": false, "outcomeText": "...", "whyPlausible": "...",
        "missedCues": "...", "correctAction": "...", "citations": [{"document": "investigation", "page": 12, "section": "3.2.2"}],
        "evidence": ["(12쪽 원문 구절 그대로)"]},
       {"id": "s1b", "label": "(행동 B)", "isBest": true, "outcomeText": "...", "whyPlausible": "...",
        "missedCues": "...", "correctAction": "...", "citations": [{"document": "investigation", "page": 13}],
        "evidence": ["(13쪽 원문 구절 그대로)"]},
       {"id": "s1c", "label": "(행동 C)", "isBest": false, "outcomeText": "...", "whyPlausible": "...",
        "missedCues": "...", "correctAction": "...", "citations": [{"document": "investigation", "page": 12}],
        "evidence": ["(12쪽 원문 구절 그대로)"]}
     ]},
    {"id": "s2", "seq": 2, "asOfSeq": 12, "clockLabel": "...", "narrative": "...", "visibleInfo": ["..."], "question": "...",
     "choices": [{"id": "s2a", ...}, {"id": "s2b", ...}, {"id": "s2c", ...}]},
    {"id": "s3", "seq": 3, "asOfSeq": 15, "clockLabel": "...", "narrative": "...", "visibleInfo": ["..."], "question": "...",
     "choices": [{"id": "s3a", ...}, {"id": "s3b", ...}, {"id": "s3c", ...}]}
  ]
}

입력
{{input_json}}
