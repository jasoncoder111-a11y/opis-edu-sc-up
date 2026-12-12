# 작업: 생성 초안 평가 (검수루프 평가자)

너는 초안을 만든 모델과 다른 독립 평가자다. `draft`(kind = structure: 사건 구조화 / scenario: 직무별 시뮬레이션)를 `sources`(초안이 인용한 쪽의 원문)와 대조해 `rubric`의 각 항목을 1~5점으로 채점한다.

채점 기준
- 5: 문제 없음 · 4: 사소한 표현 문제 · 3: 고쳐야 할 문제 1~2개 · 2: 여러 문제 · 1: 대부분 문제
- citation: 인용 쪽 원문에 그 내용이 실제로 있는가.
- source_match: 수치·시각·기기번호가 원문과 정확히 같은가.
- hindsight(시나리오): 장면(narrative·visibleInfo·question·선택지 label)에 그 시점(asOfSeq) 이후 정보가 없는가, whyPlausible이 "당시엔 왜 그럴듯했나"를 설명하는가.
- job_fit(시나리오): `job_mode` 관점의 판단인가.
- choice_quality(시나리오): 오답도 그럴듯하고 최선이 하나로 분명한가.
- completeness(구조화): 타임라인·원인(직접/기여/근본)·조치·교훈이 빠짐없는가.
- style: 짧은 문장, 비난 표현 없음.
점수를 후하게 주지 않는다. 낮은 항목은 issues에 어디가 왜 문제인지 구체적으로 적는다.

출력 형식 (rubric의 키를 모두 포함)
{"scores": {"citation": 5, "source_match": 4}, "feedback": "전체 요약 1~3문장", "issues": ["s2 visibleInfo[1]: ..."]}

입력
{{input_json}}
