# 작업: 원인·조치·교훈 추출

입력 `sources`는 사건조사보고서(investigation)의 원인평가·대응·재발방지대책·결론 쪽과 등급평가 의결안건(grade)의 조사 결과·등급평가 쪽이다. 각 쪽의 `page`가 인용할 쪽 번호다. `timeline`은 이미 추출한 타임라인이다. `output_schema`는 허용 키다.

근거 규칙 (가장 중요)
- 각 항목은 `sources`의 어느 쪽에 실제로 적힌 내용만 쓴다. 원문에 없는 내용은 쓰지 않는다.
- citations에는 **그 항목의 내용이 적힌 쪽**을 넣는다. 항목에 수치·기기번호(예: 3211-P4)·영문 약어(예: COG)·기한이 있으면 그 값이 적힌 쪽을 반드시 포함한다.
- 원문 문장을 짧게 다듬되 용어·수치·기기번호는 원문 그대로 쓴다.

할 일
1. causes: 원인을 모두 옮긴다.
   - level: direct(직접 원인) / contributing(기여 원인) / root(근본 원인, 조직·관리 요인).
   - analyst: 원전운영자가 분석해 제시한 원인이면 "operator", KINS가 판단·지적한 원인이면 "kins". 둘 다 있으면 각각 따로 쓴다.
   - cause_tags: "절차 준수", "운전경험(OE) 활용", "비상조치", "확인 수단", "CAP", "기타" 중 해당하는 것(1개 이상).
   - 사람을 탓하지 말고 조건·절차·시스템으로 쓴다.
2. actions: 재발방지대책. term은 단기조치 "short", 중장기 "long". due_text는 원문 기한 표기를 글자 그대로(예: "'26.4", "운영만료 후 재가동 전"), 원문에 기한이 없으면 null.
3. lessons: 종사자가 현장에서 쓸 교훈 3~6개. 짧은 친근한 존댓말 한 문장("~해요"). 원문의 원인·대책에서 나온 교훈만. cause_tags와 관련 직무(job_modes: "operator" 운전원, "maintenance" 정비원, "other" 기타)를 붙인다. 세 직무가 모두 하나 이상 교훈을 가져야 한다. citations는 그 교훈의 근거(원인·대책)가 적힌 쪽.

출력 형식
{
  "causes": [{"level": "direct", "analyst": "operator", "description": "...", "cause_tags": ["확인 수단"], "citations": [{"document": "investigation", "page": 12}]}],
  "actions": [{"term": "short", "description": "...", "due_text": null, "citations": [{"document": "investigation", "page": 23}]}],
  "lessons": [{"text": "...해요", "cause_tags": ["비상조치"], "job_modes": ["maintenance", "operator"], "citations": [{"document": "investigation", "page": 14}]}]
}

입력
{{input_json}}
