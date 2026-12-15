# 작업: 메타데이터와 사건 타임라인 추출

입력 `sources`는 사건조사보고서의 표지·요약·개요·사건 경위 쪽이다. 각 항목의 `page`가 인용할 쪽 번호다.
`event`는 원천 목록(index.csv)의 값이므로 다시 추출하지 않는다. `output_schema`는 타임라인 항목의 허용 키다.

할 일
1. metadata: 보고서 번호(report_no), 원자로형(reactor_type), 보고 근거(report_basis: 고시 별표 조항과 문구)를 원문 그대로 찾는다. 없으면 null. 찾은 쪽을 citations에 넣는다. metadata에 다른 키(누설량·선량 등)를 넣지 않는다.
2. timeline: "사건 전개과정"의 날짜·시각 항목을 시간순으로 모두 옮긴다.
   - seq는 1부터 빠짐없이.
   - date는 YYYY-MM-DD, time_label은 원문 시각 그대로("18:10", 원문이 초까지 적었으면 "20:55:50", 범위면 "18:20~18:41"). 시각이 없으면 null.
   - description은 원문 문장을 짧게 다듬되 수치·기기번호·시각은 원문 그대로. 원문에 없는 해석을 붙이지 않는다.
   - actor는 원문에 드러난 행위자(예: "중수전담조", "발전부 운전원"). 없으면 null.
   - is_decision_point: 사람이 판단·결정·확인·지시를 한 지점이면 true (시뮬레이션 장면 후보).
   - citations: 그 시각과 내용이 적힌 쪽.

출력 형식
{
  "metadata": {"report_no": "...", "reactor_type": "...", "report_basis": "...", "citations": [{"document": "investigation", "page": 3}]},
  "timeline": [
    {"seq": 1, "date": "2025-09-18", "time_label": "18:10", "actor": "중수전담조",
     "description": "필터 배수 및 해압 완료 판단", "is_decision_point": true,
     "citations": [{"document": "investigation", "page": 6}]}
  ]
}

입력
{{input_json}}
