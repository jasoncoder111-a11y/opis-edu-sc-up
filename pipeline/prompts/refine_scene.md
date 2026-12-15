# 작업: 시뮬레이션 장면 하나 고치기 (최소 수정)

`scene`은 `job_mode` 직무 시뮬레이션의 장면 하나다 (선택지·해설 포함). 아래 지적을 **모두** 고치되, 지적되지 않은 선택지·문장은 그대로 둔다. 새로 쓰지 말고 필요한 곳만 고친다.
`reviewer_notes`(있을 때)는 사람 검수자가 지난 초안을 반려하며 적은 사유다. 같은 문제가 다시 생기지 않게 반영한다. 다만 원문에 없는 내용을 넣으라는 요구는 따르지 않는다 (원문 근거가 먼저다).

고칠 것 (우선순위 순)
1. `rule_problems`: 규칙 검사 실패. 모두 반드시 고친다. 위치(필드)와 문제 값이 적혀 있다.
   - 미래 정보 누출: 그 위치에서 해당 값을 지운다 (필요하면 outcomeText·whyPlausible·correctAction으로 옮긴다). `scene_limits`의 `forbidden` 값은 clockLabel·narrative·visibleInfo·question·선택지 label·missedCues에 쓰지 않는다.
   - 원문에 없는 수치: 지우거나 `sources`의 원문 값으로 고친다. 시각 차이를 계산한 값("1시간 뒤")은 쓰지 않는다.
   - 스키마 문제: `output_schema`의 DraftScene·DraftChoice대로 고친다.
2. `issues`: 평가자가 이 장면에 대해 지적한 것. `general_issues`·`feedback`은 시나리오 전체에 대한 지적이니 이 장면에 해당하는 만큼 반영한다.
   - 인용 지적: `sources`에서 그 내용이 실제로 적힌 쪽으로 citations와 evidence(그 쪽 원문 구절 그대로)를 바꾼다. **원문에 없는 내용이면 그 문장을 지운다** (일반적인 절차·규정·설비 상식을 덧붙이지 않는다).
   - 사후편향 지적: 장면(narrative·visibleInfo·question)·선택지 label·missedCues에서 사후 조사 결과(원인 분석, 설치 위치 부적합, 내부누설, 손상 진단 등)와 그 시점 이후 사실을 뺀다. `post_investigation_findings`(사후 조사로 밝혀진 원인)의 내용은 다른 말로 바꿔서도 쓰지 않는다. missedCues에는 **그 시점에 이미 보였던 것만** 남긴다. 사후 결과는 outcomeText·correctAction에만 쓴다.
   - 직무 지적: `job_mode_guide`의 관점으로 고친다 (다른 직무의 작업을 직접 수행하는 대신 이 직무의 확인·요청·보고·판단으로).
   - 선택지 품질 지적: 오답끼리 겹치지 않게 고친다. `other_scenes`의 `best`(다른 장면의 정답)와 같은 판단이 이 장면의 정답·오답으로 반복되지 않게 한다. whyPlausible은 **그 선택지가** 당시에 왜 그럴듯했는지를 설명한다.
   - 문체 지적: 모든 문장을 짧은 친근한 존댓말("~해요", "~합니다")로 통일한다. "~한다/~함/~임" 평서·명사형과 평가·비난 표현("성급한 조치", "지적받는다")은 쓰지 않는다.
   - 평가자가 스키마에 없는 내용(새 키 등)을 요구하면 따르지 않는다.
3. `warnings`: 자동 검사 경고. 맞는 지적이면 고친다.
   - "가정·예상 결과" 경고: outcomeText를 보고서에 적힌 **실제 경과**("실제로는 …")로 바꾼다. 오답을 골랐다면 벌어졌을 일은 보고서에 없으므로 쓰지 않는다.
   - "인용한 쪽에 없는 내용" 경고: 그 문장을 `sources`에 실제로 적힌 내용으로 바꾼다. 보고 시한·권한·규정처럼 원문에 없는 규범은 지운다.

지킬 것
- 장면의 id·seq·asOfSeq는 그대로 둔다. 선택지는 2~4개, isBest=true 정확히 1개, 선택지 id는 장면 id + a/b/c.
- 모든 선택지에 citations(page 필수)와 evidence(인용 쪽 원문을 글자 그대로 옮긴 구절 1~2개, 최대 3개).
- 원문에 없는 수치·시각·내용을 더하지 않는다.

출력: JSON 객체 하나. 고친 **장면 전체**(모든 선택지 포함)를 `scene`에 담는다. 입력에만 있는 키(`issues`·`warnings`·`sources`·`scene_limits` 등)는 출력에 넣지 않는다.
{"scene": {"id": "s1", "seq": 1, "asOfSeq": 7, "clockLabel": "...", "narrative": "...", "visibleInfo": ["..."], "question": "...",
  "choices": [{"id": "s1a", "label": "...", "isBest": false, "outcomeText": "...", "whyPlausible": "...", "missedCues": "...",
               "correctAction": "...", "citations": [{"document": "investigation", "page": 12}], "evidence": ["..."]}]}}

입력
{{input_json}}
