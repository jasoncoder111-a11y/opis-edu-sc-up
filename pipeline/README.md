# pipeline — OPIS 사건 → 학습 콘텐츠 초안 (스프린트 2, 1차)

KINS OPIS 사건조사보고서·등급평가 PDF를 읽어 **구조화 JSON**과 **직무별 시뮬레이션 초안**을 만들고,
AI 검수루프와 출처 기록까지 남기는 Python 배치입니다 (04_TRD 6절). 결과는 `pipeline/out/`(gitignore)에 JSON으로 저장하고,
`load` 단계가 Supabase에 **초안·검수 대기**로 적재합니다. **게시는 사람만** 합니다(`/admin/scenarios`).

## 단계

| 단계 | 작업 ID | 모듈 | 내용 |
|---|---|---|---|
| collect | T2.1 | `collect.py`, `opis.py` | 사건 소스 포트(`EventSource`, Protocol) + OPIS 어댑터. 목록 → 신규 eventSeqn → 상세 → PDF 2종, 하나로 제외, HTTP/1.1·요청 간 1.5초·4회 시도 |
| parse | T2.3 | `parse.py` | PyMuPDF 쪽별 텍스트, 섹션 번호(1. / 2.2 / 3.2.1 / I. / 붙임 N) 기준 분할. 번호가 이어지는 제목만 섹션으로 인정 |
| AI 라우터 | T2.5 | `ai/` | Protocol 포트(`TextGenerator`), OpenAI 호환 어댑터, 우선순위·대체, 스로틀(분당 15), 429·5xx 백오프, 일일 체크포인트, 가짜 어댑터 |
| structure | T2.8 | `structure.py` | 메타·타임라인(호출 1) / 원인·조치·교훈(호출 2). 모든 항목에 근거 쪽 인용 |
| author | T2.9 | `author.py` | 직무(운전원·정비원·기타)별 시나리오 → 장면 → 선택지·해설. 앱 `Scenario` 타입(`src/domain/scenario.ts`)과 같은 모양 |
| 검수루프 | T2.11 | `qa/rules.py`, `qa/loop.py` | 규칙 검사 → 평가(생성과 다른 모델, `rubrics.json`) → 개선, 최대 3회 → 미달이면 `needs_attention` |
| 출처 | T2.12 | `provenance.py` | 생성물 1건당 1행: 모델·프로필·근거 쪽·프롬프트 버전·회차·점수 |
| 적재 | T2.14 | `load.py` | 실행 결과 → DB 초안(시나리오·장면·선택지·구조화·`qa_runs`·`ai_provenance`). `SUPABASE_DB_URL` 필요 |
| 그림 캡션 | T2.10 | `caption.py` | 게시 전 그림에 vision 프로필로 짧은 캡션·대체 텍스트 초안 (아래 "그림 캡션"). 게시는 관리자(`/admin/figures`) |
| 직접 작성 | T2.9 | `authored.py` | Claude가 직접 쓴 콘텐츠(`content/authored/<사건>/`)를 같은 규칙으로 검사 → load용 출력 (아래 "직접 작성 콘텐츠") |

```
pipeline/
  __main__.py      CLI
  config.py        경로, index.csv 조회
  schemas.py       pydantic 스키마 (구조화·앱 시나리오·qa_runs·provenance)
  parse.py  structure.py  author.py  provenance.py  run.py  authored.py
  textutil.py      시각·수치·기기번호 정규식 (원문 대조, 미래 정보 검사)
  grounding.py     쪽별 원문 색인: 인용 쪽 토큰 대조·인용 보정, 내용 일치율, 원문 예산
  normalize.py     결정적 정규화(스키마 밖 키 삭제·원천 메타 복원·교훈 3개), 프롬프트용 스키마 요약
  ai/              port.py  openai_compat.py  router.py  profiles.py  fake.py
  qa/              rules.py  loop.py
  prompt_loader.py 프롬프트 로더
  prompts/*.md     프롬프트 (내용 해시 = prompt_version)
  profiles.json    AI 프로필 (키 값 없음, 환경변수 이름만)
  rubrics.json     평가 루브릭·통과선 (04_TRD 6-1)
  tests/           pytest
```

## 실행

```bash
python3 -m pip install -r pipeline/requirements.txt

# 가짜 모델 (AI 호출 없음, 비용 0) — 지금 바로 끝까지 돌아간다
python3 -m pipeline run --event 2025-09-19_월성2호기 --model fake

# 실제 모델 (OpenRouter 키가 있을 때)
OPENROUTER_API_KEY=... python3 -m pipeline run --event 2025-09-19_월성2호기 --model openrouter

# 테스트
python3 -m pytest pipeline
```

옵션: `--modes operator,maintenance` (일부 직무만), `--max-rounds 3`, `--out <폴더>`, `--profiles <json>`.
종료 코드: 0 완료(`needs_attention` 포함) · 2 설정 오류(키 없음 등, 호출 안 함) · 3 일일 한도 도달(다음 실행에서 이어서) · 4 AI 호출 실패 · 5 시간 제한으로 중단(SIGTERM·Ctrl+C. 요약 파일은 남기고, 응답 캐시가 있어 다음 실행에서 이어서).
process 워크플로는 작업 제한 120분, 파이프라인은 100분에 스스로 멈춘다(`timeout`). `run.json`의 호출 기록에 응답 시간(`seconds`)이 남고 `pipeline.report`가 합계·작업별 시간을 보여 준다.

### 청크·임베딩 (T2.6, RAG 준비)

```bash
python3 -m pipeline.chunk --event 2025-09-19_월성2호기 --dry-run     # 청크 수·크기만 (DB·AI 호출 없음)
SUPABASE_DB_URL=... OPENROUTER_API_KEY=... python3 -m pipeline.chunk --event 2025-09-19_월성2호기 --model openrouter
python3 -m pipeline.chunk --all --dry-run                            # index.csv의 모든 사건 (한 건이 실패해도 나머지는 계속)
```

보고서 쪽을 800자 이내 청크로 나누고(쪽을 넘지 않음, 200자 미만 끝 조각은 앞에 붙임) `chunks` 표에 문서 단위로 지우고 다시 넣는다.
임베딩은 `profiles.json`의 `embedding.model`을 배열 입력으로 묶어 호출하고, 앞 1024차원으로 잘라 정규화해 저장한다(`embedding_model` 기록).
임베딩이 실패하면 비운 채 넣어 키워드 검색은 동작한다. 대체 모델은 벡터 공간이 달라 자동으로 넘어가지 않는다.
끝에 `합계: 사건 N건 · 청크 N개 · 임베딩 N개 · 문제 N건`과 문제 목록(index.csv에 없음·임베딩 실패·적재 실패)을 출력한다. 종료 코드: 0 완료 · 1 적재 실패 · 2 index.csv에 없는 사건.

**Actions에서 실행 (`chunk.yml`, 수동)**: Actions → `chunk (청크·임베딩 적재)` → Run workflow.

1. `event`에 사건 ID(또는 `all`)를 넣고 `dry_run`을 켠 채(기본값) 실행한다 → 실행 페이지 요약에 청크 수만 나온다. DB·AI 호출이 없다.
2. 숫자가 맞으면 `dry_run`을 끄고 다시 실행한다 → 임베딩을 만들어 `chunks` 표에 적재하고 요약에 문서별 청크 수·임베딩 수·문제를 남긴다. 운영 DB를 바꾸므로 담당자(KO) 확인 후 실행한다.

- Secret `SUPABASE_DB_URL`이 없으면 적재를 건너뛰고 청크 수만 확인한다. `OPENROUTER_API_KEY`가 없으면 적재하지 않고 멈춘다(임베딩 없이 다시 넣으면 이미 넣은 임베딩이 비워지기 때문).
- DB에 사건·문서 행이 없는 문서는 건너뛴다(요약에 `건너뜀`). 임베딩 호출은 사건당 3회 안팎, `all`(35건, 청크 약 2,400개)은 약 90회다.
- 임베딩 모델은 `profiles.json`의 `embedding`으로 고정이다(04_TRD 7절). `process.yml`에는 연결하지 않았다(별도 워크플로).

### 그림 캡션·대체 텍스트 (T2.10, vision 프로필)

```bash
SUPABASE_DB_URL=... python3 -m pipeline.caption --limit 20                       # 기본 미리보기: 대상 목록만 (AI·그림 받기·쓰기 없음)
SUPABASE_DB_URL=... python3 -m pipeline.caption --event 2025-09-19_월성2호기 --dry-run
SUPABASE_DB_URL=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... OPENROUTER_API_KEY=... \
  python3 -m pipeline.caption --apply --limit 20                                  # 캡션 초안 쓰기 (게시 안 함)
```

- 대상: `ai_captioned_at`이 비어 있고 **게시 전**(`status <> 'published'`)이며 그림 파일이 있는 `figures` 행. 최신 사건부터 `--limit`개.
- 그림은 비공개 `figures` 버킷에서 service_role 키로 60초 서명 URL을 받아 내려받고, **바이트를 data URL로** vision 프로필에 보낸다(서명 URL은 외부 제공자에게 보내지 않는다). 5MB보다 크면 건너뛴다.
- 근거: `ocr_text`(최대 1,500자)와 그 그림이 실린 보고서 쪽 본문(②parse, 최대 1,500자), 회전값. 프롬프트 `prompts/figure_caption.md`.
- 규칙 검사(쓰기 전): 캡션 60자·대체 텍스트 200자 이내, 줄바꿈 없음, 비난 표현 없음, 근거(OCR·쪽 본문·쪽 번호)에 없는 숫자 없음. 어기면 오류를 붙여 다시 요청(최대 2번), 그래도 어기면 그 그림은 쓰지 않고 실패로 센다.
- 쓰기(한 트랜잭션): `figures.ai_caption`·`ai_description`(대체 텍스트)·`ai_captioned_at` + `ai_provenance` 1행(`target_type='figure'`, `purpose='vision'`, 모델·프로필·근거 쪽·프롬프트 버전). `status`·`qa_status`·사람 캡션(`caption`)은 바꾸지 않는다. 그 사이 게시된 그림은 쓰지 않는다.
- 체크포인트: 쓴 그림은 `ai_captioned_at`으로 다음 실행에서 빠진다. 응답 캐시 `out/_caption/calls.jsonl`·호출 수 `out/_state`는 다른 단계와 같은 라우터 기능. 일일 예산을 다 쓰면 멈추고 종료 코드 3(다시 실행하면 이어서).
- 출력에는 그림 id·사건·쪽·개수·모델만 찍고 **캡션 본문은 찍지 않는다**(공개 저장소 Actions 로그). 캡션은 `/admin/figures` 그림 카드에서 `🤖 AI 생성 · 검수 전` 라벨과 함께 본다. 관리자가 게시하면 학습자 갤러리가 그 대체 텍스트를 `img alt`로 쓴다(게시·검수 전에는 쓰지 않음).
- 종료 코드: 0 완료 · 1 DB 오류 · 2 설정 오류(호출 안 함, 가짜 모델로 `--apply` 포함) · 3 일일 한도 · 4 일부 그림 실패.
- **Actions (`caption.yml`, 수동, Environment `production` 승인)**: 입력 `event`(비우면 전체)·`limit`(기본 20)·`dry_run`(기본 켬). 먼저 `dry_run`으로 대상 목록을 확인하고, 담당자(KO) 확인 뒤 끄고 실행한다. 필요: Secret `SUPABASE_DB_URL`·`SUPABASE_SERVICE_ROLE_KEY`·`OPENROUTER_API_KEY`(production), Variable `SUPABASE_URL`(없으면 기본 주소), 마이그레이션 035 적용.

`--model fake`는 프롬프트 입력을 정규식으로 읽어 그럴듯한 JSON을 만드는 **결정적 가짜**입니다. 흐름·스키마·규칙 검증용이며 AI 생성물이 아닙니다(출처에 `fake/*`로 남음).

### 출력 (`pipeline/out/<사건ID>/`)

| 파일 | 내용 |
|---|---|
| `parsed.json` | 문서별 쪽 텍스트(물리 쪽 번호 = 인용 번호, 인쇄 쪽 표기 `label`), 섹션 |
| `structured.json` | `metadata`·`timeline`·`causes`·`actions`·`lessons` + `status`·`qa_status`·`qa_iterations` |
| `scenarios/<mode>.json` | 앱 `Scenario` JSON (camelCase, `status: draft`, `isSample: false`) |
| `scenarios/<mode>.anchors.json` | 장면별 시점 `as_of_seq` (미래 정보 검사 근거, 앱에는 안 들어감) |
| `scenarios/<mode>.evidence.json` | 선택지 id → 인용 쪽 원문 발췌(`evidence`). 앱 시나리오에서는 빠지고 DB `choices.evidence`로 적재해 검수 화면에서 대조 |
| `qa_runs.json` | 검수루프 회차별 규칙 문제·점수·피드백 (04_TRD `qa_runs`) |
| `provenance.json` | 생성물별 출처 (04_TRD `ai_provenance`) |
| `run.json` | 실행 요약, 호출 로그 |
| `_cache/calls.jsonl`, `../_state/usage-*.json` | 체크포인트 (응답 캐시, 날짜별 호출 수) |

## 직접 작성 콘텐츠 (authored, 12-15 KO 결정)

무료 모델 대신 **Claude(Claude Code)가 보고서 PDF를 읽고 직접 쓴** 구조화·시나리오를 적재하는 경로입니다. AI 작성물이라 **검수 대기 초안**으로만 적재되고 게시는 사람이 합니다.

```bash
python3 -m pipeline.authored 2025-09-19_월성2호기            # 검사 → pipeline/out/<사건>/ (load용)
python3 -m pipeline.authored 2025-09-19_월성2호기 --strict   # 경고도 실패로
python3 -m pipeline.load pipeline/out/2025-09-19_월성2호기 --dry-run
```

- **원본** (`content/authored/<사건>/`, 커밋함): `structured.json`(StructuredEvent, snake_case, `status`·`qa_*`는 CLI가 채움), `scenarios/<operator|maintenance|other>.json`(AuthorDraft, camelCase: 장면 `asOfSeq`·선택지 `evidence` 포함, 앱 내보내기 때 빠짐), 선택 `author.json` `{"model": "..."}`(없으면 `anthropic/claude-opus-5-5 (Claude Code)`).
  보고서 원문을 길게 옮기지 않습니다(근거 발췌 `evidence`는 인용 쪽의 짧은 구절). 쪽 번호는 `parse.py`의 PDF 물리 쪽입니다.
- **검사**: run.py와 같은 `check_structure`·`check_scenario`(스키마, 인용 쪽 존재, 원문에 없는 수치, 비난 표현, 장면 3~5·선택지 2~4·최선 1, 미래 정보 누출, 인용 쪽 시각)와 경고(`structure_warnings`·`scenario_warnings`: evidence 원문 대조, 문장 일치율, 가정형 결과문, 중복 선택지·장면 간 같은 정답), 그리고 메타 고정값이 index.csv와 같은지. **입력은 고치지 않습니다**(정규화·인용 보정 없음).
  규칙 문제가 있으면 출력 없이 종료 코드 1, `--strict`면 경고도 1. 없는 사건·원본은 2.
- **출력**: run.py와 같은 파일(`parsed.json`·`structured.json`·`scenarios/*`·`qa_runs.json`·`provenance.json`·`run.json`). `qa_status=passed` = 규칙 통과·평가 모델 없음(`qa_runs.feedback`에 "직접 작성 · 규칙 검사 통과 · 평가 모델 없음 · 사람 검수 전 게시 금지"),
  출처 `model`·`generator_model` = 작성 모델, `profile` = `authored`, `prompt_version` = `{"authored": 원본 파일 해시}`. `load`는 그대로 `status='review'`로 적재합니다.
- **2차 의견(선택)**: `--second-opinion openrouter`(`OPENROUTER_API_KEY` 필요) 또는 `fake`. 기존 `evaluate` 프롬프트·`rubrics.json`으로 1회 채점해 점수·지적을 `qa_runs`에 남기고, 통과선 미달이면 `needs_attention`. 개선(refine)은 하지 않습니다. CI·워크플로에서는 쓰지 않습니다.
- **Actions (`load-authored.yml`, 수동)**: 입력 `event`·`dry_run`(기본 켬). 켜면 검사(`--strict`)·적재 미리보기만, 끄면 `SUPABASE_DB_URL`로 적재합니다(운영 DB 변경이라 담당자 확인 후). AI 호출 없음.
- **테스트**: `tests/test_authored.py`가 커밋된 원본의 규칙 문제·경고 0을 확인합니다. 원본을 고치면 `python -m pipeline.authored <사건> --strict`로 먼저 확인하세요.

## 수집 (collect, T2.1)

```bash
python3 -m pipeline.collect --dry-run   # 신규 eventSeqn만 확인 (목록 요청만(2021년~ 약 6쪽), 상세·PDF·파일 쓰기 없음)
python3 -m pipeline.collect             # 신규 사건 PDF + index.csv 행 추가
python3 -m pipeline.collect --since 2017-01-01 --only 954,959,935,956,949 [--dry-run]   # 기본 범위 밖 특정 사건만
```

- **`--only` (특정 사건만, 12-16)**: 쉼표로 구분한 eventSeqn만 봅니다(목록의 다른 행은 세지도, 받지도 않음). 기본 범위(2021년~) 밖 사건이면 `--since`로 목록 기간을 넓혀 함께 씁니다.
  신규 감지(index.csv에 있으면 건너뜀)·등급 `-`/`평가예정`·하나로 제외 규칙은 그대로이고, 목록에 없는 번호는 "실패"(종료 코드 4)로 알립니다.
  2017~2020 인적오류 선별 8건(12-16 KO 결정)과 기계 결함 선별 5건·계측 결함 4·전기 결함 1 선별 5건·외부 영향 2·기타 1·기계 결함 1·전기 결함 1 선별 5건·외부 영향 4·기계 결함 1 선별 5건·2012~2015 인적오류 선별 5건·2012년 이후 등급평가 사건 나머지 57건(12-16)을 이것으로 받았습니다. 주간 자동 수집(`collect.yml`)은 `--only` 없이 기본 범위 그대로입니다.

- **목록**: OPIS "사고·고장 검색" `https://opis.kins.re.kr/accident/SearchAccidentFailPresent.do` (기본값, `OPIS_LIST_URL`로 바꿀 수 있음). **0등급 사건도 나옵니다**(2026-12-16에 바꿈.
  전에 쓰던 "1등급이상사건 목록" `FirstGradMoreEvent.do`에는 0등급 사건이 없어 1034(2026-08-19 한울4호기, 0등급)를 놓쳤습니다).
  사이트 검색 폼과 같은 POST: `searchYN=Y`, `searchStartEventDateFull`=`--since`, `searchEndEventDateFull`=오늘(YYYYMMDD), `currentPage`=1부터(한 쪽 10건, 최신 먼저).
  새 eventSeqn이 없는 쪽(빈 쪽이나 마지막 쪽 반복)이 나오면 멈춥니다(상한 100쪽). 행 = 순번·시설·일자·원전상태·사건제목(`f_goDetailPop('…')`)·출력 2칸·계통·원인·정지유형·등급.
- **신규 감지**: `data/index.csv`의 `OPIS_eventSeqn`에 없는 사건만 상세를 읽고 PDF를 받습니다. 기존 사건은 요청하지 않고, index.csv의 기존 행은 바이트 그대로 둡니다.
  새 행은 머리글 바로 아래(최신 먼저)에 들어가며 쉼표는 전각(，)으로 바꿉니다(앱의 단순 CSV 읽기 `src/domain/indexCsv.ts`).
- **고장원인 (12-16)**: 목록 행의 원인 칸(`인적 오류`·`기계 결함`·`전기 결함`·`계측 결함`·`외부 영향`·`기타`)을 그대로 index.csv 마지막 열 `고장원인`에 씁니다(상세 쪽이 아니라 목록에서 읽음).
  기존 43행은 같은 날 받은 2016-12-16~2026-12-16 목록에서 eventSeqn으로 채웠습니다. 앱 사건 칩(등급 · 고장원인 · 안전문화 결여)에 쓰이며, 구조화 원인마다 붙는 원인유형 태그(CAUSE_TAGS, `normalize`)와는 다른 값입니다.
- **제외** (출력 첫 줄에 사유별 건수, 아래에 사건마다 `제외: eventSeqn=… (사유)`): 목록 행의 발생일이 `--since`(기본 2021-01-01, 기존 수집 범위) 이전이면 상세 요청 전에 거릅니다.
  목록 등급이 `-`(**등급 비대상** — 상세에 조사보고서만 있고 등급평가가 없음, 수집 여부는 차후 결정)이나 `평가예정`(**등급 평가예정** — 제목 앞에 "(조사중)", 평가가 끝나 등급이 붙으면 다음 실행에서 받음)이면 받지 않습니다.
  하나로(연구로) 사건 = 호기·사건명에 `하나로`/`HANARO`가 있으면 받지 않습니다. 상세 링크가 없는 행은 "실패"로 알립니다.
- **상세**: `https://opis.kins.re.kr/accident/AccidentFailPresentDetailPop.do?eventSeqn=<n>` (GET, `OPIS_DETAIL_URL`의 `{seqn}` 자리표시로 바꿀 수 있음).
  th→td 라벨에서 `사건발생(발견)일자`·`사건제목`·`시설`(호기)을, "사건 등급평가" 표에서 `안건번호`·`확정등급`을 읽습니다.
  안건번호는 쪽에 `126-1`만 있어, 안건 파일 이름의 `제2026-2회`를 붙여 기존 표기 `126-1 (제2026-2차)`로 만듭니다(파일 이름에 차수가 없으면 `126-1`만).
- **첨부**: 사이트 스크립트와 같은 form POST. 조사보고서 `/common/EventFileDownLoad.do`(`eventSeqn`·`seqn`·`reptDivCd`), 등급평가 `/common/GradeAgendaFileDownLoad.do`(`agendaSeqn`·`seqn`·`langDivCd`).
- **저장**: `data/reports/YYYY/YYYY-MM-DD_호기/YYYY-MM-DD_호기_{조사보고서,등급평가}.pdf`. 같은 날·같은 호기 폴더가 이미 있으면 `_eventSeqn`을 붙입니다.
  두 PDF(`%PDF`로 시작하는지 확인)를 모두 받아야 그 사건을 기록하고, 하나라도 실패하거나 첨부가 아직 없으면(등급평가 전) 건너뛰어 다음 실행에서 다시 시도합니다.
- **요청**: HTTP/1.1 고정(`--http1.1`), 요청 간 1.5초, 연결 오류·429·5xx는 2·4·8초 백오프로 최대 4회, 제한 시간 60초 (04_TRD 6-2).
- **안전문화 결여 등급상향**: OPIS 상세 쪽에 없습니다(등급평가 PDF 본문에만 있음). 새 행은 그 열을 **비워 두고** 경고합니다 → 등급평가 PDF의 "추가 요인 고려"를 보고 index.csv에 `1`/`0`을 직접 채웁니다.
  빈 칸은 앱·파이프라인에서 `0`(상향 아님)으로 읽히므로 병합 전에 채워야 합니다.
- **수집 뒤**: `npm run gen:events`로 `src/generated/events.json`을, `npm run gen:seed`로 `supabase/seed.sql`을 다시 만듭니다(단위 테스트가 events.json과 index.csv가 같은지 확인).
  사건 수를 확인하는 테스트(`src/domain/event.test.ts`, `e2e/`, `supabase/tests/10_rls.test.sql`)는 index.csv·events.json·seed에서 수를 세므로 고치지 않습니다. DB 적재(T2.2)는 따로 합니다.
- 종료 코드: 0 완료(신규 없음 포함) · 2 인자 오류 · 4 목록 실패 또는 일부 사건 실패(성공한 사건은 저장).
- **실제 사이트 확인 (2026-12-15)**: (옛 1등급이상사건 목록) `--dry-run` → `기존 10건 · 제외 1건(하나로 2026-03-12) · 신규 2건(1032, 1033)`. 이어서 실제 수집으로 `2026-07-01_월성4호기`·`2026-08-11_새울3호기` PDF 4개와 index.csv 2행을 추가했습니다(요청 8번).
- **실제 사이트 확인 (2026-12-16, 사고·고장 검색)**: `--dry-run` → `기존 37건 · 제외 17건(등급 평가예정 2 · 등급 비대상 15) · 신규 1건(1034)` (2021년~ 55건 = 기존 37 + 제외 17 + 신규 1).
  이어서 실제 수집으로 `2026-08-19_한울4호기` PDF 2개와 index.csv 1행을 추가했습니다(안전문화 결여: 등급평가 PDF "해당없음" → `0`).
  테스트(`tests/test_opis.py`)는 실제 쪽에서 행 몇 개와 표만 남긴 작은 HTML을 씁니다(오프라인).
- **실제 사이트 확인 (2026-12-16, `--only`)**: `--since 2017-01-01 --only 954,959,935,956,949 --dry-run` → `기존 0건 · 제외 0건 · 신규 5건`, 실제 수집으로 5건 PDF 10개와 index.csv 5행을 추가했습니다
  (안전문화 결여: 등급평가 PDF "안전 문화 : 해당 됨 … 안전문화 결여 +1" → 954·959·935 = `1`, "해당 없음" → 956·949 = `0`).
  이어서 보류했던 3건을 같은 방식으로 받았습니다: `--since 2017-01-01 --only 932,931,924 --dry-run` → `기존 0건 · 제외 0건 · 신규 3건`, 실제 수집으로 PDF 6개(기존 PDF와 md5 겹침 없음)와 index.csv 3행
  (안전문화 결여 모두 `0`: 932 등급평가 9쪽 "안전문화 결여 (Safety Culture Issues): 해당 없음", 924 등급평가 9쪽 "안전 문화 : 해당 없음",
  931 등급평가 8쪽 결과표 — 개시사건·안전기능 저하 해당 없음으로 기초등급 0 = 상정등급 0, 추가 요인 항목 없음).
  다음으로 고장원인을 넓혀 기계 결함 5건(12-16 결정)을 받았습니다: `--since 2017-01-01 --only 923,928,936,940,967 --dry-run` → `기존 0건 · 제외 0건 · 신규 5건`, 실제 수집으로 PDF 10개(기존 PDF와 md5 겹침 없음)와 index.csv 5행, `고장원인`은 collect가 목록 원인 칸에서 `기계 결함`으로 채움
  (안전문화 결여: 923 등급평가 10쪽 "안전 문화 : 고리3호기 사건의 교훈을 적절하게 반영하지 않았기 때문에 해당", 11쪽 결과표 기초등급 0 + 안전문화결여 1 = 상정등급 1 → `1`.
  "해당 없음" → 928 9쪽·936 10쪽·940 8쪽·967 13쪽 = `0`).
  이어서 계측 결함 4건·전기 결함 1건(12-16)을 받았습니다: `--since 2017-01-01 --only 939,934,933,926,948 --dry-run` → `기존 0건 · 제외 0건 · 신규 5건`, 실제 수집으로 PDF 10개(표지 제목·호기·사건일 확인, 기존 PDF와 md5 겹침 없음)와 index.csv 5행(`고장원인` 939·934·933·926 계측 결함, 948 전기 결함).
  939(신고리3호기 사건)는 OPIS 목록이 지금 이름으로 주어 폴더가 `2018-08-21_새울1호기`이며, 보고서 속 옛 이름 신고리3호기도 기준표 `formerNames`로 같은 호기(saeul-1)로 해석됩니다
  (안전문화 결여: 948 등급평가 15쪽 "안전 문화 : 해당 됨 — 고리 4호기 사건(2015.09.03.) 재발방지 후속조치(써지보호기 제거)를 적시에 이행하지 않아 동일 원인 재발", 16쪽 결과표 기초등급 0 + 안전문화 결여 +1 = 상정등급 1 → `1`.
  "해당 없음" → 939 9쪽·934 9쪽·933 13쪽·926 9쪽 = `0`).
  948 조사보고서(55쪽)는 글꼴 인코딩 탓에 텍스트 레이어에서 한글이 추출되지 않습니다(PyMuPDF 한글 0자, 그림으로는 정상) — parse·직접 작성 전에 OCR 등 다른 읽기 방법이 필요합니다.
  이어서 외부 영향 2·기타 1·기계 결함 1·전기 결함 1(12-16)을 받았습니다: `--since 2017-01-01 --only 963,943,955,966,925 --dry-run` → `기존 0건 · 제외 0건 · 신규 5건`, 실제 수집으로 PDF 10개(표지 제목·호기·사건일 확인, 기존 PDF와 md5 겹침 없음)와 index.csv 5행
  (`고장원인` 963·943 외부 영향, 955 기타, 966 기계 결함, 925 전기 결함). 폴더 `2020-09-03_고리4호기`(963)·`2018-10-06_한울1，한울2`(943)·`2019-07-11_한빛3，한빛4`(955)·`2020-09-07_한울1，한울2`(966)·`2017-05-28_월성1호기`(925).
  같은 날 여러 사건: 963은 태풍 마이삭(2020-09-03) 사건 6건 중 대표 1건(조사보고서는 고리3·4호기, 등급평가는 신고리1·2·고리3·4호기 공통), 943은 태풍 콩레이(2018-10-06) 한울1·2 사건으로 짝 사건 945(한울3·4)는 받지 않았습니다(조사보고서 하나가 두 사건을 함께 다룸, 2018-13/14호).
  "외 1개 호기" 사건(943·955·966)은 상세 쪽 호기 칸("한울1, 한울2")을 수집기 규칙대로 쉼표만 전각으로 바꿔 `한울1，한울2`로 두고, 앱(`src/domain/plant.ts`)은 공동 사건 이름을 첫 호기(대표 호기)로 해석합니다.
  925 월성1호기는 영구정지 호기라 발전소 선택지에는 없고 해석(노형·정보 카드)만 됩니다
  (안전문화 결여: "안전 문화 : 해당 없음" → 925 10쪽·955 10쪽(결과표 11쪽)·963 16쪽·966 11쪽(결과표 12쪽), 943은 추가 요인 항목 없이 Below Scale/Level 0(10쪽)·결과표 상정등급 0(11쪽) → 다섯 건 모두 `0`).
  955 조사보고서는 텍스트 레이어에서 표지·요약의 숫자·일부 기호가 빠집니다(한글은 추출됨, 그림으로는 정상 — 표지는 그림으로 확인) — 날짜·수치를 인용할 때는 그림으로 확인이 필요합니다.
  마지막으로 외부 영향 4·기계 결함 1(12-16)을 받았습니다: `--since 2016-12-01 --only 921,945,962,960,965 --dry-run` → `기존 0건 · 제외 0건 · 신규 5건`, 실제 수집으로 PDF 10개와 index.csv 5행. 폴더 `2016-12-20_한울5호기`(921, 1등급)·`2018-10-06_한울3，한울4`(945)·`2020-09-03_고리3호기`(962)·`2020-09-03_신고리1호기`(960)·`2020-09-03_고리2호기`(965).
  공동 보고서라 PDF가 이미 받은 사건과 같은 파일입니다(md5 같음): 945 조사보고서 = 943, 962 조사보고서·등급평가 = 963, 960 등급평가 = 963. 965 조사보고서는 고리1·2호기(964·965) 공동, 960 조사보고서는 신고리1·2호기(960·961) 공동입니다.
  안전문화 결여: 921 등급평가 9쪽 "안전 문화 : 해당 (안전문화-품질보증)", 기초 0 → 상정등급 1(10쪽) = `1`. 965 10쪽·962 16쪽·960 16쪽 "해당 없음", 945는 추가 요인 항목 없이 Below Scale/Level 0(11쪽)·상정등급 0(12쪽) = `0`.
  2016-12-16 이후 등급 확정 사건 중 받지 않은 것은 964(고리1, 965와 공동 보고서)·961(신고리2, 960과 공동 보고서) 2건입니다.
  2012~2015 인적오류 5건(12-16)도 받았습니다: `--since 2012-01-01 --only 892,884,860,855,832 --dry-run` → `기존 0건 · 제외 0건 · 신규 5건`, 실제 수집으로 PDF 10개(기존 PDF와 md5 겹침 없음)와 index.csv 5행. 폴더 `2015-05-14_월성4호기`(892)·`2014-10-01_한빛2호기`(884)·`2013-04-14_고리4호기`(860)·`2012-11-26_한울6호기`(855, 원문 이름 울진 6호기)·`2012-02-09_고리1호기`(832, **2등급**, 영구정지 호기라 해석만 되고 발전소 선택지에는 없음).
  안전문화 결여: 832 등급평가 10쪽 "해당있음 … 1등급상향하여2등급적용", 855 9쪽·860 9쪽·884 11쪽 "안전문화 결여" 상향 = `1`, 892 7쪽 "해당 없음" = `0`. 855 등급평가는 텍스트 레이어에서 숫자가 빠져 있어 인용할 때 그림 확인이 필요합니다.
  이어서 2012년 이후 등급평가를 받은 사건의 나머지 57건을 한 번에 받았습니다(12-16 KO 결정): `--since 2011-10-01 --only 853,826,902,…` → 신규 57건, PDF 114개, index.csv 57행(모두 128건). 2012-1차 위원회가 평가한 2011년 10~12월 4건(825~828) 포함. 2012년 이후 남은 것은 등급 비대상 `-` 37건(등급평가서 없음)과 평가예정 2건(1035·1036)입니다.
  안전문화 결여 `1`: 902 10쪽·895 10쪽·886 12쪽·878 10쪽·867 9쪽·859 9쪽. 857(한울1, 1등급)은 안전문화가 아니라 "공통원인 고장"으로 +1(9·10쪽)이라 `0`. 914~917은 추가 요인 항목이 비어 있고(9쪽) 913은 항목이 없어 `0`, 나머지는 "해당 없음" = `0`.
  공동 보고서(같은 파일): 914~917(경주 지진 월성1~4, 두 문서 모두), 964 조사 = 965, 961 조사·등급 = 960, 859 조사 = 860. 859는 같은 날 같은 호기 사건(860)이 있어 폴더가 `2013-04-14_고리4호기_859`입니다.
  886·854·853·852·847·846 등급평가는 텍스트 레이어에서 숫자가 대부분 빠져 있어 인용할 때 그림 확인이 필요합니다.
- **한계**: 등급평가가 여러 번 있거나(표에 자료 행이 2개 이상) 조사보고서가 여러 개인 상세 쪽은 아직 못 봤습니다 — 지금은 첫 자료 행, 이름에 `조사보고서`가 든 첫 파일을 씁니다.
  DB·Storage 적재는 T2.2.

### 주 1회 자동 수집 (`.github/workflows/collect.yml`, T2.13)

- **언제**: 매주 월요일 09:00 KST(`cron: 0 0 * * 1`, UTC) + Actions에서 수동 실행. 예약 실행은 main에 있는 파일로만 돕니다.
- **수동 실행 `dry_run`**: 기본 **켬** — 목록만 읽어 신규 eventSeqn을 요약에 보여 줍니다(상세·PDF·브랜치·PR 없음). 손으로 누른 실행이 실수로 PR을 만들지 않게 하려는 것입니다. 끄면 예약 실행과 같이 실제로 수집합니다.
- **신규 없음**: 요약에 `신규 없음`을 남기고 정상 종료합니다.
- **신규 있음**: `collect/<YYYY-MM-DD>`(KST 날짜) 브랜치에 새 PDF·`data/index.csv`·`src/generated/events.json`·`supabase/seed.sql`을 `github-actions[bot]`으로 커밋하고 main으로 PR(`data: OPIS 신규 사건 N건 수집 (<날짜>)`)을 엽니다.
  PR 본문에 사건별 발생일·호기·사건명·등급·eventSeqn·파일 크기와 체크리스트 "안전문화결여_등급상향: 사이트에 값이 없음 — 등급평가 PDF의 '추가 상향 요인 안전문화 결여' 확인 후 채우기"가 들어갑니다. 병합은 사람이 그 열을 채운 뒤 합니다.
- 같은 날짜 브랜치가 이미 있으면 사이트에 요청하지 않고 건너뜁니다. 일부 사건 실패(종료 코드 4)면 받은 사건만 PR로 올리고 실행은 실패로 표시합니다.
- 시크릿은 `GITHUB_TOKEN`만 씁니다(권한 `contents`·`pull-requests`·`actions: write`). PAT는 쓰지 않습니다.
- **담당자 1회 설정**: Settings → Actions → General → Workflow permissions → **"Allow GitHub Actions to create and approve pull requests"** 켜기(꺼져 있으면 PR 만들기에서 실패).
- **CI**: GITHUB_TOKEN으로 만든 PR에는 `pull_request` CI가 자동으로 돌지 않습니다. 그래서 수집 워크플로가 PR을 만든 뒤 그 브랜치에 `ci.yml`을 workflow_dispatch로 실행합니다(이 경우는 허용됨).
  검사가 PR에 안 붙어 있으면 PR을 닫았다가 다시 열거나, Actions → CI → Run workflow에서 `collect/<날짜>` 브랜치를 골라 실행합니다.

## DB 적재 (load, T2.14)

```bash
SUPABASE_DB_URL='postgresql://…' python3 -m pipeline.load pipeline/out/2025-09-19_월성2호기
python3 -m pipeline.load pipeline/out/2025-09-19_월성2호기 --dry-run   # DB 없이 무엇을 적재할지만
```

- `SUPABASE_DB_URL`이 없으면 안내만 출력하고 종료 코드 0 (시크릿 등록 전에도 Actions가 실패하지 않음). 실패 시 1, 폴더 없음 2.
  오류 메시지에는 연결 문자열을 찍지 않습니다.
- 한 트랜잭션으로 적재합니다. 중간에 실패하면 아무것도 남지 않습니다.
- **상태**: AI 검수 `passed`·`needs_attention` → `status='review'`(검수 대기열), 그 밖 → `draft`. 적재는 절대 게시하지 않습니다.
  AI 통과선(인용 5점 등)은 그대로이고, 미달 초안은 버리지 않고 사람이 검토해 게시할 수 있습니다.
- **재적재(같은 사건·직무)**: 게시 승인 이력(`reviews.decision='approve'`)이 없는 미게시 시나리오가 있으면 그 행을 제자리에서 교체합니다
  (id·version 유지 → 반려 기록이 이어짐, 장면·선택지·`qa_runs`·`ai_provenance`는 새로). 없으면 새 행을 `version = 최대+1`로 만듭니다.
  **게시본과 게시 이력이 있는 행은 건드리지 않습니다.** 새 버전을 사람이 게시하면 이전 게시본은 자동으로 내려갑니다(DB 함수 `review_scenario`).
- **구조화**: `events`는 `source_folder`(=사건 ID)로 찾아 비어 있는 열(`event_time`·`reactor_type`·`report_no`·`report_basis`)만 채웁니다(제목·상태 등은 그대로).
  DB에 없는 사건은 `draft` 사건으로 추가합니다. 타임라인·원인·조치·교훈은 표마다 그 사건의 게시 행이 있으면 건너뜁니다.
  구조화의 `qa_runs`·`ai_provenance`는 사건당 한 벌이라, **네 표 중 하나라도 게시 행이 있으면 바꾸지 않습니다**(게시 내용의 출처 보호, 안내 출력). 게시 행이 없는 표의 새 초안은 적재되지만 그 실행의 검수 기록·출처는 남지 않습니다 — 필요하면 `/admin/structure`에서 게시본을 내린 뒤 다시 적재합니다.
- **반려 사유**: `/admin/scenarios`에서 반려하면 `reviews.comment`에 사유가 남습니다. `python -m pipeline.feedback --event <사건>`이 그 사건의 **게시되지 않은** 시나리오에 달린 사유를 직무별로 최근 3건(각 500자)까지 읽어 `pipeline/out/<사건>/reviewer_notes.json`에 씁니다(DB는 읽기만). 다음 실행은 이 파일을 `reviewer_notes`로 작성·개선 프롬프트에 넣습니다. 파일이 없으면 입력이 그대로라 응답 캐시도 유지됩니다. `process.yml`은 `SUPABASE_DB_URL`이 있을 때 실행 전에 자동으로 가져오고, 이 파일은 아티팩트에 넣지 않습니다. 사유 글은 AI 제공자에게 전달되므로 개인정보를 적지 않습니다.
- 테스트: `python3 -m pytest pipeline/tests/test_load.py`(행 매핑, DB 없이), 로컬 시험 DB 통합 테스트는 `DB_TEST_PYTEST=1 npm run db:test`.

## 담당자(KO)가 할 일

1. **GitHub Secret 등록**: 저장소 Settings → Secrets and variables → Actions → New repository secret
   - 이름 `OPENROUTER_API_KEY`, 값 = OpenRouter API 키.
   - (DB 적재) 이름 `SUPABASE_DB_URL`, 값 = Supabase 대시보드 → Connect → **Session pooler**(IPv4) 연결 문자열(비밀번호 포함).
     Actions 러너는 IPv6 전용 Direct connection에 못 붙을 수 있어 Session pooler를 씁니다. 백업 워크플로와 같은 시크릿입니다.
     등록 전에는 적재 단계가 건너뛰어집니다. 먼저 마이그레이션 `20261212000012_scenario_review.sql`을 운영 DB에 적용해야 합니다.
2. **기본 모델 확인**: 아래 모델 ID가 지금도 OpenRouter 무료(`:free`)로 제공되는지 https://openrouter.ai/models 에서 확인하고, 바뀌었으면 `pipeline/profiles.json`의 `model`만 고칩니다. (이 개발 환경에서는 OpenRouter 모델 목록에 접속할 수 없어 확인하지 못했습니다.)
3. **실행**: Actions → `process (콘텐츠 파이프라인)` → Run workflow → 사건 ID 입력. 결과는 실행 페이지의 아티팩트(`pipeline-out-<run id>`, 14일 보관)로 받습니다.
   일일 한도에 걸리면 경고만 남기고 끝나며, 같은 사건으로 다시 실행하면 캐시(Actions cache)를 읽어 이어서 처리합니다.

## 기본 모델·프로필 (제안)

| 프로필 | 용도 | 모델 | 이유 |
|---|---|---|---|
| `generate-primary` | 구조화·시나리오 생성·개선 | `nvidia/nemotron-3-ultra-550b-a55b:free` | 대형 추론 모델, 1M 문맥(보고서 전체 입력) |
| `generate-fallback` | 〃 대체 | `google/gemma-4-31b-it:free` | 다른 제공자, 다국어(한국어) 강점 |
| `evaluate-primary` | 검수루프 평가 | `meta/muse-ember-1.1:free` | 생성 모델과 다른 계열(자기평가 편향 방지, 03_PRD 14절) |
| `evaluate-fallback` | 〃 대체 | `google/gemma-4-26b-a4b-it:free` | 또 다른 계열 |
| `vision-primary` | 그림 캡션(T2.10) | `nvidia/nemotron-3.5-super-vl:free` | 그림 입력(image_url)을 받는 VL 모델. 실행 전 openrouter.ai/models에서 입력에 image가 있는지 확인 |
| `vision-fallback` | 〃 대체 | `google/gemma-4-31b-it:free` | 다른 제공자, 멀티모달(확인 필요) |

- 라우터는 평가 때 **그 초안을 만든 모델을 후보에서 뺍니다** (`exclude_models`). 생성·평가 프로필이 같은 모델로 설정돼도 자기평가가 되지 않습니다.
- 공통: Base URL `https://openrouter.ai/api/v1`, 키는 `OPENROUTER_API_KEY` 환경변수, `response_format: json_object`, temperature 0.2.
- 한도: 분당 15회 스로틀, 하루 800회 예산(OpenRouter 무료 일 1,000회 중 RAG용 200회 남김, 04_TRD 6-1). 429·5xx·시간 초과는 4·8·16·32·60초(`Retry-After` 우선, `profiles.json`의 `max_retries`·`backoff_base`·`backoff_cap`) 백오프로 5회 재시도 후 다음 프로필로. 프로필당 최대 2분을 기다린다 — 평가 모델의 503이 수십 초씩 이어져 14초로는 한 회차 평가를 통째로 잃었다(run 49212593834).
- 사내망 엔드포인트도 같은 형식으로 `profiles.json`에 `base_url`·`api_key_env`만 바꿔 추가할 수 있습니다.

## 사건 1건당 AI 호출 수 (추정)

| 경우 | 호출 수 | 계산 |
|---|---|---|
| 최소 (모두 1회차 통과) | **18~24회** | 구조화 2 + 평가 1 + 직무 3 × (뼈대 1 + 장면 3~5 + 평가 1). 가짜 모델로 월성2는 21회(장면 4개씩) |
| 보통 (일부 1회 개선) | 약 21~30회 | 개선 1 + 재평가 1이 몇 항목에 추가 |
| 최대 (모든 항목 3회차까지) | 약 40회 | 구조화 2+평가 3+개선 2 = 7, 직무별 뼈대 1+장면 5+평가 3+개선 2 = 11 × 3 |

2단계 작성(뼈대 → 장면별 선택지)으로 직무당 생성 호출이 1회에서 4~6회로 늘었습니다. 시나리오 개선(refine)도 장면별이라 회차당 1회가 아니라 지적받은 장면 수(1~5회, 최상위 필드 지적이 있으면 +1)만큼 호출합니다 — 위 표의 "개선" 횟수는 그만큼 늘어 최대 경우는 약 70회입니다. 호출당 약 2분이라 한 번에 끝나지 않으면 100분에 스스로 멈추고 다음 실행이 응답 캐시로 이어갑니다.
JSON 형식 오류 재요청(호출당 최대 2회)과 429 재시도는 별도로 일일 예산에서 차감됩니다. 입력 크기는 월성2 기준 호출당 약 1.2만~3.7만 자(한국어+JSON)로, 128K 문맥 모델이면 충분합니다.
하루 800회 예산이면 최대 경우로도 20건입니다(04_TRD 6-1의 "하루 최대 20건"과 맞고, 사건당 추정 20~30회는 보통 경우에 해당).

## 규칙 검사 (LLM 호출 전, 무료)

- 공통: pydantic 스키마, 인용 문서·쪽이 실제로 있는지, 단위 붙은 수치가 원문에 있는지, 비난 표현
- 구조화: 타임라인 seq 연속·시간순, 시각이 인용한 쪽 원문에 있는지, 의사결정 지점 존재, 직접 원인 존재, 세 직무 모두 교훈 보유
- 시나리오: 장면 3~5개, 장면 seq, 선택지 2~4개·최선 정확히 1개, 해설 3요소, 선택지별 인용(쪽 번호 필수),
  **미래 정보 누출**: 장면 시점(`as_of_seq`) 이후 타임라인에만 나오는 시각·수치가 장면(narrative·visibleInfo·question·선택지 label)·놓친 단서(missedCues)나 장면 시각에 보이면 실패. 선택 후 공개되는 결과(outcomeText)·whyPlausible·correctAction은 검사하지 않음

규칙이 실패하면 LLM 평가 없이 바로 개선(refine) 단계로 갑니다.

## 근거·수렴 장치 (AI 호출 없음)

| 장치 | 내용 |
|---|---|
| 2단계 작성 | 시나리오를 한 번에 쓰게 하면 모델이 장면 1개만 쓰고 스스로 끝냈다(`finish_reason=stop`, 잘림 아님). 그래서 ① `author_outline`: 장면 후보에서 3~5개를 골라 뼈대만 → ② `author_scene`: 장면마다 따로 선택지·해설(앞 장면의 정답 label을 넘겨 장면마다 다른 판단을 묻게 함). 장면·선택지 id는 파이프라인이 매긴다. 선택지 2~4개·최선 1개가 아니면 그 장면만 다시 요청하고, 한 장면이 실패해도 남은 장면은 살린다 |
| 원문 제공 | 작성(author)에 구조화 자료가 인용한 쪽의 **원문**(쪽 번호 표시, 약 3.2만 자 예산)을 함께 준다. 인용은 이 쪽들 중 내용이 실제로 적힌 쪽만 |
| 평가 원문 | 평가자에게 초안이 인용한 **모든 쪽**(많이 인용된 쪽부터 3만 자 예산, 넘친 쪽은 `omitted`)을 준다. 예전에는 12쪽에서 잘려 investigation 뒤쪽이 빠졌다 |
| 근거 발췌 | 시나리오 선택지마다 `evidence`(인용 쪽 원문 구절 1~2개)를 받는다. 조금 바뀐 발췌(일치 75% 이상)는 원문 구간으로 맞추고 그 쪽 인용을 덧붙인다(정규화), 그래도 없으면 경고. 앱 내보내기 때 뺀다 |
| 장면 시점 제한 | 타임라인 seq별로 그 시점에 아직 알 수 없는 시각·수치(`scene_limits[seq].forbidden`)를 계산해 작성·평가·개선에 넣는다 |
| 정규화 | 회차마다 규칙 검사 전: 스키마에 없는 키 삭제(기록), 메타의 원천 목록 값 복원, 시나리오 교훈 3개 초과분 자르기, 장면 seq 다시 매기기, 이후 값이 든 visibleInfo 항목 빼기(깨끗한 항목이 남을 때만), 선택지 evidence 3개 초과분 자르기, 원문에 없는 수치가 든 문장 빼기(narrative·missedCues·outcomeText·whyPlausible·correctAction, 다른 문장이 남을 때만), 개선 응답에 빠진 최상위 키·장면(id 기준 패치 병합)은 이전 값 유지 |
| 인용 보정 | 항목의 핵심 토큰(시각·단위 수치·기기번호·드문 영문 약어)이 인용 쪽에 없고 다른 쪽에 있으면 가장 가까운 그 쪽 인용을 **덧붙인다**(바꾸지 않음, 기록 남김). 시나리오 선택지는 약어만으로는 덧붙이지 않는다(요약 쪽이 붙어 감점됐다) |
| 인용 정리 | 시나리오 선택지에서 **근거 없는 인용 쪽을 뺀다**(평가자 감점이 누락보다 과잉 인용에 몰려 있었다). 발췌(evidence)가 글자 그대로 적힌 쪽을 기준으로, 발췌가 없는 쪽은 ① 해설의 시각·수치·기기번호가 그 쪽에만 있거나 ② 다른 인용 쪽에 없는 해설 내용을 10% 이상 혼자 설명할 때만 남긴다. 기준 쪽이 없으면 빼지 않는다. 같은 쪽 중복 인용도 하나로 |
| 경고 | 인용 쪽과 내용 일치율(한글 2글자 묶음)이 낮은 항목, 인용 쪽에 없는 기한, 중복 선택지, 장면 간 같은 정답. **평가를 막지 않고** 평가자·개선 입력에 함께 넣는다 |
| 장면별 개선 | 시나리오는 **지적받은 장면마다 따로** 고친다(`refine_scene`): 그 장면과 그 장면의 규칙 문제·경고·평가자 지적만 주고 장면 전체를 돌려받는다. 전체를 한 번에 고치게 하면 지적 12~13건 중 일부만 반영되고 장면이 응답에서 빠졌다. 제목·요약·원인 사슬·교훈 지적은 `refine_summary` 한 번으로. 규칙 문제가 그대로면 그 장면만 다시 묻고, 한 장면이 실패해도 남은 장면은 고친다. 장면에 속하지 않는 규칙 문제(장면 수 부족 등)가 있을 때만 전체 개선(`refine_scenario`)으로 간다 |
| 최소 수정 | 개선 프롬프트는 이전 초안 + 규칙 문제 전체 + 경고 + 평가 점수·지적 전체를 받고 지적된 곳만 고친다. 전체 개선은 고친 장면만 보내는 패치(id로 병합. 장면 하나를 최상위 객체로 돌려줘도 패치로 받는다). 스키마 밖 요구(누설 총량 필드 등)는 따르지 않는다 |
| 최선 초안 | 끝내 미달이면 마지막 회차가 아니라 가장 나았던 회차(규칙 문제 수 → 통과선 부족분 → 경고 수)의 초안을 남긴다 (`run.json` `selected_rounds`) |

`qa_runs.json`의 회차별 `normalized`(보정 기록)·`warnings`(경고)도 `python -m pipeline.report`가 요약 출력한다.
회차 줄의 `평가 생략(규칙 미통과)`은 설계대로 LLM 평가를 건너뛴 것이고, `평가 실패`는 모든 평가 프로필이 실패한 것이다. `호출 오류` 줄에는 작업 이름(task)·실패 사유(`run.json` 호출 기록의 `message`, 예: `빈 응답`·`JSON이 아닌 응답`)·걸린 시간을 함께 보인다 (run 49441113126: 시나리오 평가의 일시 `bad_output`이 재시도로 회복됐는데, 규칙 미통과로 평가를 생략한 구조화 회차의 `평가 None`과 겹쳐 구조화 평가 실패로 오인됐다).

## 아직 안 한 것 (다음 단계)

- 수집(T2.1): 주 1회 `collect.yml`(T2.13)이 PR까지만 만든다(병합·DB 적재는 사람), 새 행의 안전문화 결여 등급상향 열은 사람이 채움, 등급 비대상(`-`) 사건은 수집하지 않음(차후 결정)
- 사람 검수 반려 사유는 시나리오만 이어집니다(위 "반려 사유"). 장면 단위로 사유를 나누지 않고 직무 전체에 같은 글을 넣으며, `reviews.reason_code`는 쓰지 않습니다
- 구조화(타임라인·원인·조치·교훈) 검수 화면 — 지금은 시나리오만 사람 검수, 구조화 행은 `review` 상태로 적재만
- 그림 추출(T2.4)·캡션(T2.10)
- 청크·임베딩(T2.6): 코드·단위 테스트·수동 워크플로 `chunk.yml`까지. 운영 적재는 담당자(KO)가 워크플로를 실행해야 한다(dry_run → 실제)
- 텍스트가 없는 스캔 쪽은 OCR하지 않음 (예: 2022-12-22 고리3호기 앞부분은 섹션이 잡히지 않음)
- TODO: author 단계가 장면마다 `causeTags`(원인유형 태그, `CauseTag` 값)를 채우기 — 앱 배지 진척 근거. `AppScene` 스키마에도 추가 필요. 지금은 예시 시나리오만 `data/samples/*.cause-tags.json` 사이드카로 보충
- 실제 모델 출력 품질 확인: 월성2로 3회 실행해 다듬는 중. 구조화는 source_match 5·completeness·style 통과선까지 왔지만 citation(5 필수)이 3~4에 머물고,
  시나리오는 citation 2~3·choice_quality 2~3으로 미달(모두 `needs_attention`, 사람 검수 대상). 그 뒤 3~5건으로 확대 (07_실행계획 스프린트 2)
