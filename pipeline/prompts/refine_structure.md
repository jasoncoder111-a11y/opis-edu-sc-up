# 작업: 사건 구조화 초안 개선

`draft`는 사건 구조화 초안이다. `rule_problems`(규칙 검사 실패 목록)와 `evaluation`(평가자 점수·지적)을 모두 해결하도록 고친다.
`sources`는 초안이 인용한 쪽의 원문이다. 원문에 없는 내용을 더하지 말고, 근거가 없으면 그 항목을 빼거나 원문대로 고친다.
지적되지 않은 부분은 그대로 둔다. seq는 1부터 빠짐없이, 모든 항목에 citations를 유지한다.

출력: draft와 같은 형식의 **전체** JSON 객체 (event_id, metadata, timeline, causes, actions, lessons).

입력
{{input_json}}
