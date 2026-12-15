# 작업: 직무 모드별 사건 재구성 시뮬레이션 — ② 장면 하나의 선택지·해설

`scene`은 이미 정해진 장면 하나다 (시점 `asOfSeq`, 상황 narrative, 가용 정보 visibleInfo, 질문 question). 장면 내용은 바꾸지 않는다.
이 장면의 **선택지(choices)만** 만든다. `job_mode`(직무)와 `job_mode_guide`에 맞추고, `output_schema`의 키·개수만 쓴다.
`reviewer_notes`(있을 때)는 사람 검수자가 지난 초안을 반려하며 적은 사유다. 같은 문제가 다시 생기지 않게 반영한다. 다만 원문에 없는 내용을 넣으라는 요구는 따르지 않는다 (원문 근거가 먼저다).

근거 규칙 (가장 중요)
- `sources`는 인용할 수 있는 쪽의 원문이다. 모든 선택지의 citations는 이 쪽들 중 **해설(whyPlausible·missedCues·correctAction)과 outcomeText 내용이 실제로 적힌 쪽**이다. page는 필수.
- 선택지마다 `evidence`에 해설의 근거가 되는 원문 구절 1~2개를 **인용한 쪽에서 글자 그대로** 옮긴다 (각 10~60자). 해설은 이 구절에서 벗어나지 않게 쓴다.
- 원문에 없는 내용은 쓰지 않는다. 일반적인 비상절차·보고 규정·설비 상식처럼 그럴듯해도 `sources`에 없으면 쓰지 않는다.
- 수치·시각·기기번호는 원문 표기 그대로. 시각 차이를 계산한 값("2시간 뒤" 등)처럼 원문에 없는 수치는 만들지 않는다.

선택지(choices) 규칙
- **2~4개**(보통 3개), isBest=true는 정확히 1개.
- 선택지는 `scene.question`에 대한 답으로, 그 시점에 실제로 할 수 있는 서로 다른 행동이다. 오답끼리 뜻이 겹치지 않게 하고, 오답도 당시엔 그럴듯해야 한다.
- `taken_best_labels`는 앞 장면들의 정답이다. 이 장면의 정답 label은 그것들과 **다른 행동**이어야 한다. `other_scenes`(다른 장면의 시점·질문)와 겹치지 않는, 이 시점만의 판단을 묻는다.
- id는 장면 id + a/b/c (예: `scene.id`가 "s2"면 "s2a", "s2b", "s2c").
- 사후편향 금지: label과 missedCues에는 **seq ≤ scene.asOfSeq 인 타임라인 항목에서 알 수 있는 정보만** 쓴다. `scene_limits`의 `forbidden` 값(그 시점에 아직 알 수 없는 시각·수치)과 사후 조사로 밝혀진 사실(causes의 원인, 최종 누설량 등)은 label·missedCues에 절대 쓰지 않는다.
- `post_investigation_findings`는 **사후 조사로 밝혀진 원인**이다. 그 시점의 사람은 몰랐던 내용이므로 label·missedCues에 쓰지 않는다 (같은 뜻을 다른 말로 바꿔 써도 안 된다). missedCues에는 `scene.visibleInfo`와 seq ≤ scene.asOfSeq 타임라인에 나온, 그때 눈에 보였던 것만 쓴다. 원인은 outcomeText·correctAction에서만 설명한다.
- 직무: 선택지는 `job_mode`가 **직접 하는 일**(`job_mode_guide`)이어야 한다. 다른 직무의 작업은 그 직무에 요청·확인·보고하는 행동으로 쓴다 (예: 운전원이 정비 작업을 직접 하지 않는다).
- 해설 순서: whyPlausible(**이 선택지가** 당시엔 왜 그럴듯했나) → missedCues(놓친 단서: **그 시점에 이미 보였던 것만**) → correctAction(이렇게 하면 돼요, 보고서 근거).
- outcomeText는 선택 후 공개되는 **실제 경과**다: 보고서에 적힌, 실제로 일어난 일만 쓴다 (이후 정보를 써도 되지만 원문에 적힌 값만). 오답 선택지도 "이 선택을 했다면 ~했을 것", "~할 수 있습니다" 같은 **가정·예상 결과를 쓰지 않는다** (보고서에 없어 인용할 수 없다). 대신 "실제로는 …"으로 그때 실제로 한 조치와 그 뒤 경과를 알려 준다. 그래서 같은 장면의 선택지끼리 outcomeText가 비슷해도 된다.
- correctAction은 보고서의 조사 결과·재발방지대책·절차 내용으로만 쓴다. 보고 시한·권한·책임·규정처럼 **원문에 없는 규범을 만들지 않는다**.
- 문체: **모든 문장**을 짧은 친근한 존댓말("~해요", "~했어요", "~합니다")로 쓴다. "~한다/~했다" 평서체와 "~함/~임/~필요" 명사형으로 끝내지 않는다 (label도 "~해요"/"~하기"처럼 한 가지로 통일). 비난·평가 표현("성급한", "안일한", "지적받는다") 금지. "틀렸다" 대신 "이 함정을 이제 피할 수 있어요".

출력 형식 (JSON 객체 하나. choices만 담고, 장면·다른 키는 쓰지 않는다)
{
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
  ]
}

입력
{{input_json}}
