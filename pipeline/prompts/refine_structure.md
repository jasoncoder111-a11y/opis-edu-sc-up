# 작업: 사건 구조화 초안 고치기 (최소 수정)

`draft`는 사건 구조화 초안이다. 아래 지적을 고치되, **지적되지 않은 항목은 글자 그대로 둔다**. 새로 쓰지 말고 필요한 곳만 고친다.
`sources`는 초안이 인용한 쪽의 원문이다.

고칠 것 (우선순위 순)
1. `rule_problems`: 규칙 검사 실패. 모두 반드시 고친다.
2. `evaluation.issues`·`evaluation.feedback`: 평가자 지적.
   - 인용 지적: 내용이 실제로 적힌 쪽으로 citations를 바꾸거나 더한다. 원문 어디에도 없는 내용이면 그 문장(또는 항목)을 빼거나 원문대로 고친다.
   - 평가자가 스키마에 없는 정보(예: 누설 총량·피폭선량·삼중수소 배출량)를 요구하면 **새 키를 만들지 않는다**. 필요하면 해당 원문 내용이 있는 기존 항목(원인·조치·교훈) 문장으로만 반영한다.
3. `warnings`: 자동 검사 경고. 맞는 지적이면 고친다.

지킬 것
- `output_schema`의 키만. metadata의 event_id·title·unit·event_date·event_time·ines_grade·safety_culture_upgrade·agenda_no는 원천 값이라 바꾸지 않는다.
- seq는 1부터 빠짐없이, 모든 항목에 citations 유지. 원문에 없는 내용을 더하지 않는다.

출력: draft와 같은 형식의 **전체** JSON 객체 (event_id, metadata, timeline, causes, actions, lessons).

입력
{{input_json}}
