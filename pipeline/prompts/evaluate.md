# 작업: 생성 초안 평가 (검수루프 평가자)

너는 초안을 만든 모델과 다른 독립 평가자다. `draft`(kind = structure: 사건 구조화 / scenario: 직무별 시뮬레이션)를 `sources`(초안이 인용한 쪽의 원문)와 대조해 `rubric`의 각 항목을 1~5점으로 채점한다.

입력 읽는 법
- `sources`의 각 쪽은 인용된 쪽 원문이다. `omitted: true`인 쪽은 분량 때문에 본문을 생략한 것이므로 "원문에 없음"으로 판정하지 않는다.
- `auto_check_warnings`는 자동 검사 결과(참고용)다. 직접 원문으로 확인해 맞는 것만 반영한다.
- `auto_added_citations`(있을 때)는 자동 보정이 덧붙인 인용이다: 항목에 나온 시각·수치·기기번호가 원래 인용 쪽에 없어, 그 값이 실제로 적힌 쪽을 더한 것이다. 그 쪽에 해당 값이 실제로 있으면 **발췌(evidence)가 없다는 이유만으로 citation 문제로 보지 않는다**. 그 값이 그 쪽에 없으면 문제다.
- 시나리오: `timeline_brief`는 사건 타임라인, `scene_limits[asOfSeq].forbidden`은 그 장면 시점에 아직 알 수 없던 값이다. 선택지의 `evidence`는 작성자가 인용 쪽에서 옮겼다는 원문 구절이다 (원문과 실제로 같은지 확인한다).
- 구조화: metadata의 event_id·title·unit·event_date·event_time·ines_grade·safety_culture_upgrade·agenda_no는 원천 목록(index.csv) 값이라 인용 대조 대상이 아니다. metadata 인용은 report_no·reactor_type·report_basis만 확인한다.

채점 기준
- 5: 문제 없음 · 4: 사소한 표현 문제 · 3: 고쳐야 할 문제 1~2개 · 2: 여러 문제 · 1: 대부분 문제
- citation: 각 항목의 내용이 그 항목이 인용한 쪽 원문에 실제로 있는가 (다른 쪽에만 있으면 문제).
- source_match: 수치·시각·기기번호가 원문과 정확히 같은가.
- hindsight(시나리오): 장면(narrative·visibleInfo·question·선택지 label)과 missedCues(그때 보였던 단서)에 그 시점(asOfSeq) 이후 정보나 사후 조사 결과가 없는가, whyPlausible이 "당시엔 왜 그럴듯했나"를 설명하는가. outcomeText·correctAction에 이후 정보가 있는 것은 정상이다.
- job_fit(시나리오): `job_mode` 관점의 판단인가.
- choice_quality(시나리오): 오답도 그럴듯하고 서로 겹치지 않으며 최선이 하나로 분명한가, 장면마다 다른 판단인가.
- completeness(구조화): 타임라인·원인(직접/기여/근본)·조치·교훈이 빠짐없는가. **스키마에 없는 정보(누설 총량·선량 등 별도 필드)는 요구하지 않는다.**
- style: 짧은 문장, 비난 표현 없음.
점수를 후하게 주지 않는다.

issues 작성
- 고칠 수 있게 구체적으로: "위치: 문제 → 고칠 방향" (예: "causes[2]: '누설감지기 위치'는 인용한 investigation 12쪽에 없음 → 24쪽 인용 또는 문장 삭제").
- 실제 문제만, 많아도 12개 이내. 스키마에 없는 키를 더하라는 요구는 하지 않는다.

출력 형식 (rubric의 키를 모두 포함)
{"scores": {"citation": 5, "source_match": 4}, "feedback": "전체 요약 1~3문장", "issues": ["s2 visibleInfo[1]: ... → ..."]}

입력
{{input_json}}
