# 작업: 시뮬레이션의 제목·요약·원인 사슬·교훈 고치기 (최소 수정)

`summary_fields`는 `job_mode` 직무 시뮬레이션의 최상위 필드다 (장면은 따로 고친다). `problems`의 지적만 고치고, 지적되지 않은 필드는 그대로 둔다.

- 원문(`sources`)에 없는 내용·수치·원인 표현은 지우거나 원문 표현으로 줄인다.
- causeChain: 원인 사슬 3~6단계(짧은 구), 순서는 원문의 경과대로. lessons: 이 직무에 맞는 핵심 교훈 **정확히 3개**. difficulty: 1~5.
- 문체: 짧은 친근한 존댓말, 비난 표현 없음.
- 스키마에 없는 키를 만들지 않는다.

출력: JSON 객체 하나. 고친 필드만 넣는다 (title, summary, difficulty, causeChain, lessons 중에서).
{"causeChain": ["...", "..."], "lessons": ["...", "...", "..."]}

입력
{{input_json}}
