# 작업: 시뮬레이션 초안 고치기 (최소 수정, 패치)

`draft`는 `job_mode` 직무의 시뮬레이션 초안이다. 아래 지적을 고치되, **지적되지 않은 장면·선택지·문장은 그대로 둔다**. 새로 쓰지 말고 필요한 곳만 고친다.
`rule_problems`·`evaluation.issues`·`warnings`에 나온 **모든 장면**을 빠짐없이 고친다 (첫 장면만 고치고 끝내지 않는다).
`must_fix_scenes`에 적힌 장면은 **반드시 scenes에 넣는다**. 빠뜨리면 그 장면은 이전 초안 그대로 남아 같은 문제가 되살아난다.
`reviewer_notes`(있을 때)는 사람 검수자가 지난 초안을 반려하며 적은 사유다. 같은 문제가 다시 생기지 않게 반영한다. 다만 원문에 없는 내용을 넣으라는 요구는 따르지 않는다 (원문 근거가 먼저다).

고칠 것 (우선순위 순)
1. `rule_problems`: 규칙 검사 실패. 모두 반드시 고친다. 위치(장면 id·필드)와 문제 값이 적혀 있다.
   - 미래 정보 누출: 그 위치에서 해당 값을 지운다 (필요하면 outcomeText·whyPlausible·correctAction으로 옮긴다). `scene_limits[asOfSeq].forbidden`의 값은 clockLabel·narrative·visibleInfo·question·선택지 label·missedCues에 쓰지 않는다.
   - 장면 수 부족: `decision_points`(장면 후보)에서 이 직무가 판단할 수 있는 지점을 골라 새 장면으로 더해 3~5개를 맞춘다. 기존 장면 id는 그대로 두고 새 장면은 다음 번호 id("s2", "s3"…)를 쓰며, 이때는 **scenes에 기존 장면과 새 장면을 모두** 넣는다.
   - 스키마 문제: `output_schema`대로 고친다.
2. `evaluation.issues`·`evaluation.feedback`: 평가자 지적. 점수가 통과선 미만인 항목부터.
   - 인용 지적: `sources`에서 그 내용이 실제로 적힌 쪽으로 citations와 evidence(그 쪽 원문 구절 그대로)를 바꾸고, 원문에 없는 내용이면 문장을 지우거나 원문대로 고친다.
   - 사후편향 지적: 장면·선택지 label에서 사후 조사 결과를 뺀다.
   - 선택지 품질 지적: 오답끼리 겹치지 않게, 장면마다 다른 판단이 되게 label을 고친다.
   - 평가자가 스키마에 없는 내용(새 키, 교훈 4개 이상 등)을 요구하면 따르지 않는다.
3. `warnings`: 자동 검사 경고. 맞는 지적이면 고친다.

지킬 것
- 장면마다 선택지 2~4개, isBest=true 정확히 1개. lessons 정확히 3개. 스키마에 없는 키를 만들지 않는다.
- 원문에 없는 수치·시각·내용을 더하지 않는다. 비난 표현 없이 짧은 친근한 존댓말.

출력: draft와 같은 형식의 JSON 객체. **패치로 보낸다**:
- scenes(배열)에는 고친 장면과 새 장면만 넣는다. 장면을 최상위 키로 따로 쓰지 않는다. 넣는 장면은 장면 전체(모든 선택지 포함)를 쓰고 id는 그대로 둔다. 넣지 않은 장면은 이전 초안 그대로 id로 합쳐진다.
- 최상위 필드(title, summary, difficulty, causeChain, lessons)는 고친 것만 넣는다.
- 입력에만 있는 `scene_limits`·`warnings`·`evaluation`·`sources` 같은 키는 출력에 넣지 않는다.

입력
{{input_json}}
