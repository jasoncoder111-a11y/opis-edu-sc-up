# 작업: 시뮬레이션 초안 개선

`draft`는 `job_mode` 직무의 시뮬레이션 초안이다. `rule_problems`(규칙 검사 실패 목록)와 `evaluation`(평가자 점수·지적)을 모두 해결하도록 고친다.

- 미래 정보 누출 지적: 해당 장면의 narrative·visibleInfo·question·선택지 label에서 asOfSeq 이후 정보를 지운다 (outcomeText로 옮길 수 있다).
- 최선 선택지는 장면마다 정확히 1개, 선택지는 2~4개.
- 인용은 `structured`·`sources`에 있는 실제 쪽만 쓴다. 원문에 없는 수치·시각을 만들지 않는다.
- 비난 표현 없이 짧은 친근한 존댓말.
- 지적되지 않은 부분은 그대로 둔다.

출력: draft와 같은 형식의 **전체** JSON 객체 (title, summary, difficulty, causeChain, lessons, scenes[asOfSeq 포함]).

입력
{{input_json}}
