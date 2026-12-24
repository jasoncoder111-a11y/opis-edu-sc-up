# OPIS-EDU

KINS [OPIS](https://opis.kins.re.kr)에 공개된 원전 사건조사보고서와 등급평가 의결안건을 활용해, 원전 종사자가 사건을 "판단해 보며" 배우는 모바일 우선 교육 시스템입니다.

## 폴더 구조

```
docs/                       설계문서 (PRD, TRD, UX/UI, Tasklist 등)
data/
  index.csv                 사건 목록 (37건)
  reports/
    2021/
      2021-03-22_한울1호기/
        2021-03-22_한울1호기_조사보고서.pdf
        2021-03-22_한울1호기_등급평가.pdf
    2022/ ... 2025/
```

앱 코드는 저장소 루트에 있습니다.

```
src/            Next.js 앱 (domain · ports · adapters · content-types · features · app)
supabase/       마이그레이션 · 시드 · RLS 테스트
e2e/            Playwright 모바일 E2E
scripts/        index.csv → 사건 JSON·시드 생성, DB 테스트, 성능 측정(perf-lcp.mjs)
```

## 개발

```bash
npm ci
npm run dev          # http://localhost:3000 (로컬 모드: 로그인·DB 없이 체험)
npm run lint && npm run typecheck && npm test && npm run build
npm run db:test      # Docker로 로컬 Postgres를 띄워 마이그레이션·RLS 검증 (운영 DB 미접속)
npm run e2e          # 빌드 후 Playwright E2E
npm run gen:events && npm run gen:seed   # index.csv를 바꾼 뒤 실행
```

- 지금은 **로컬 모드**: 사건 목록은 `data/index.csv`, 시나리오는 `data/samples/`(예시·미검수), 학습 기록은 브라우저에만 저장됩니다.
- 키·비밀번호는 저장소에 넣지 않습니다. Vercel 환경변수와 GitHub Secrets에만 둡니다.

## 운영: Supabase 휴면 방지·백업

| 워크플로 | 주기 | 하는 일 | 필요한 값 |
|---|---|---|---|
| `.github/workflows/keepalive.yml` | 매일 03:17 UTC | REST API로 가벼운 읽기 요청 (7일 미사용 일시정지 방지) | Variables `SUPABASE_PUBLISHABLE_KEY` (선택: `SUPABASE_URL`) |
| `.github/workflows/backup.yml` | 매주 일요일 18:40 UTC | `pg_dump`(public 스키마 구조+데이터) → gzip → gpg 암호화 → 아티팩트 30일 보관 | Secrets `SUPABASE_DB_URL`, `BACKUP_PASSPHRASE` |

- 예약 실행은 main 브랜치에 있는 파일로만 돕니다. Actions 탭에서 `Run workflow`로 바로 실행해 볼 수도 있습니다.
- 공개 저장소는 60일 동안 커밋 등 활동이 없으면 GitHub가 예약 실행을 멈춥니다. 멈추면 Actions 탭에서 다시 켜 주세요.
- 백업 범위: `auth`(사용자 계정)와 Storage 파일 본문은 넣지 않습니다. 스키마는 `supabase/migrations`로도 다시 만들 수 있습니다.

### 값 등록 (저장소 Settings → Secrets and variables → Actions)

1. **`SUPABASE_PUBLISHABLE_KEY`** (Variables 탭 → New repository variable): 앱의 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`와 같은 공개 키(`sb_publishable_...`). 공개 키라 Secret이 아니어도 됩니다. 없으면 keepalive가 실패로 알려 줍니다.
2. **`SUPABASE_DB_URL`** (Secrets 탭 → New repository secret)
   - Supabase 대시보드 → 프로젝트 → 상단 **Connect** → **Session pooler**의 URI를 복사합니다.
     형태: `postgresql://postgres.<프로젝트ref>:[YOUR-PASSWORD]@aws-0-<리전>.pooler.supabase.com:5432/postgres`
   - `[YOUR-PASSWORD]`를 DB 비밀번호로 바꿔 넣습니다 (비밀번호에 `@`·`:`·`/` 등이 있으면 URL 인코딩).
   - 이 값이 없으면 백업 작업은 안내(notice)만 남기고 정상 종료합니다.
3. **`BACKUP_PASSPHRASE`** (Secrets 탭 → New repository secret): 백업 암호화용 긴 암호(예: 단어 6개 이상). 비밀번호 관리자에 따로 보관하세요. 잃어버리면 백업을 풀 수 없습니다.
   - 공개 저장소의 아티팩트는 GitHub에 로그인한 누구나 내려받을 수 있어, 이 값이 없으면 덤프는 확인만 하고 **업로드하지 않습니다**.

비밀번호·연결 문자열은 채팅·이슈·커밋에 쓰지 말고 위 화면에만 입력합니다.

### 복원

Actions → `backup` 실행 → Artifacts에서 `db-backup-<실행번호>`를 내려받아 압축(zip)을 풉니다.

```bash
gpg -d opis-edu-public-<시각>.sql.gz.gpg > dump.sql.gz   # BACKUP_PASSPHRASE 입력
gunzip dump.sql.gz                                        # → dump.sql
# 내용을 먼저 확인한 뒤, 복원할 DB(새 프로젝트 권장)의 연결 문자열로 적용
psql "<복원할 DB의 연결 문자열>" -v ON_ERROR_STOP=1 --single-transaction \
  -c 'SET session_replication_role = replica' -f dump.sql
```

- `profiles` 등은 `auth.users`를 참조하므로, 사용자 계정이 없는 새 프로젝트에서는 위처럼 `session_replication_role = replica`로 외래키 검사를 끄고 넣은 뒤 계정을 다시 초대해야 합니다.
- `schema "public" already exists` 오류가 나면 `dump.sql`의 `CREATE SCHEMA public;` 줄을 지우고 다시 실행합니다.
- 운영 DB 복원은 KO 확인 후 진행합니다.

## 운영: 하루 한 번 알림 (T5.7, Web Push)

값이 하나라도 없으면 설정 화면은 "하루 한 번 알림은 준비 중이에요."만 보이고, 보내기는 아무것도 하지 않습니다. 순서대로 등록합니다.

1. **마이그레이션 033 적용**: Actions → `migrate` → dry run으로 `20261212000033_push_notifications.sql`이 대기 목록에 있는지 본 뒤 실제 적용.
2. **VAPID 키 만들기** (내 PC에서 한 번만, 저장소 폴더 밖에서):
   ```bash
   npx web-push generate-vapid-keys --json
   ```
   나온 `publicKey`·`privateKey`를 비밀번호 관리자에 보관합니다. **파일로 저장하거나 커밋하지 마세요.** 비공개 키를 바꾸면 기존 구독이 모두 무효가 되어 사용자가 다시 켜야 합니다.
3. **보내기 시크릿 만들기**: 긴 임의 문자열 하나 (예: `openssl rand -hex 32`).
4. **Vercel 환경변수** (Project → Settings → Environment Variables, Production): `VAPID_PUBLIC_KEY`(=publicKey), `VAPID_PRIVATE_KEY`(=privateKey), `VAPID_SUBJECT`(연락용 `mailto:<운영 메일>` 또는 `https://<운영 주소>`, localhost 금지), `PUSH_CRON_SECRET`(3번 값). `SUPABASE_SERVICE_ROLE_KEY`도 있어야 합니다. 등록 뒤 재배포.
5. **GitHub Environment** (Settings → Environments → New environment `push-notify`):
   - Required reviewers는 **켜지 않습니다**(매시 실행이 승인 대기로 멈춤).
   - **Deployment branches and tags → Selected branches → `main`만** (꼭 제한하세요: 다른 브랜치의 워크플로가 시크릿을 쓰지 못하게).
   - Environment secret `PUSH_CRON_SECRET`(3번과 같은 값), Environment variable `SITE_URL`(운영 주소, `https://`로 시작, 예: `https://<운영 도메인>`).
   - `SITE_URL`·`PUSH_CRON_SECRET`은 **이 환경에만** 둡니다. 저장소 Variables/Secrets에 같은 이름을 만들지 마세요.
6. **확인**: Actions → `push-notify` → Run workflow. 로그에 `HTTP 200 {"ready":true,...,"devices":0,...}`가 나오면 연결 완료. 실제 수신은 휴대폰에서 설정 → 알림을 켜고 받을 시각을 다음 정시로 골라 확인합니다 (iPhone은 Safari "홈 화면에 추가"한 앱에서만 받습니다).

| 워크플로 | 주기 | 하는 일 | 필요한 값 |
|---|---|---|---|
| `.github/workflows/push-notify.yml` | 매시 7분 UTC + 수동 | 운영 `/api/push/send` 호출 → 그 시를 고른 사람에게 하루 한 번 알림 | Environment `push-notify`(main만): Secret `PUSH_CRON_SECRET`, Variable `SITE_URL` |

- 한 번 실행은 45초까지 보냅니다(200명씩 묶음). 그 안에 못 보낸 사람은 그날 건너뜁니다 — 수백 명 이상으로 늘면 다시 봅니다.
- 받는 주소는 알려진 푸시 서비스(Chrome·Edge의 FCM, Firefox, Safari, Windows WNS)만 저장합니다.

## 운영: DB 마이그레이션 (`migrate.yml`)

`supabase/migrations` 중 운영 DB에 아직 없는 파일을 번호 순서대로 적용합니다. 수동 실행만 하고, 운영 DB 변경이라 실행마다 담당자 승인을 받습니다.

1. **처음 한 번**: Settings → Environments → New environment → 이름 `production` → **Required reviewers**에 본인 추가 → 저장. (`SUPABASE_DB_URL`은 위의 저장소 Secret을 그대로 씁니다.)
2. Actions → `migrate` → Run workflow, **`dry_run` 켠 채** 실행 → Review deployments에서 승인 → 요약(Summary)에서 파일별 상태(기록됨 / 적용됨으로 봄 / 대기)와 사전 점검(Postgres 15 이상, `extensions.show_trgm('감속재')` 등)을 확인합니다. DB는 바뀌지 않습니다.
   - SQL 편집기로 손으로 적용해 적용 기록(`supabase_migrations.schema_migrations`)이 없으면 "public 표가 이미 있는데 적용 기록이 없습니다"로 멈춥니다. 손으로 적용한 **마지막 버전**(예 `20261212000012`)을 `assume_applied_through`에 넣고 다시 실행합니다. 실제 적용 때 그 버전까지를 기록으로 남기므로 다음부터는 필요 없습니다.
   - 일부만 적용하려면 `target`에 마지막 버전을 넣습니다.
3. 요약이 맞으면 **`dry_run`을 끄고 같은 값으로** 다시 실행합니다. 먼저 `backup`이 돌아 암호화 백업을 남기고(`BACKUP_PASSPHRASE` 필요), 승인 후 파일마다 한 트랜잭션(파일 적용 + 기록 1행)으로 적용합니다. 실패하면 그 파일은 통째로 되돌아가고 뒤 파일은 적용하지 않습니다. 요약에 적용·실패가 남습니다.
4. 같은 값으로 다시 실행하면 "적용할 마이그레이션 없음"이어야 합니다.

- `assume_applied_through`를 실제보다 작게 넣으면 이미 있는 파일을 다시 돌리다 대부분 "already exists"로 실패하고 되돌아갑니다(데이터는 그대로). 크게 넣으면 그 파일을 건너뛰므로, 확실하지 않으면 작게 넣습니다.
- 스크립트는 `scripts/migrate.sh`, CI(`db` 작업)가 `scripts/migrate-test.sh`로 로컬 Postgres에서 두 번 실행해 두 번째는 적용 0개인지 확인합니다.

## 운영: 신규 사건 반영 (등급 확정 후)

OPIS에 새 사건이 올라오면 **등급평가가 확정된 뒤** 이 순서로 앱에 넣습니다. 사람이 할 일은 ②의 PR 확인, ④의 적재 승인, ⑤의 검수·게시입니다.

| 단계 | 누가 | 무엇을 | 확인 |
|---|---|---|---|
| ① 자동 수집 | `collect.yml` (매주 월 09:00 KST) | OPIS 「사고·고장 검색」에서 2021년 이후·index.csv에 없는 사건을 찾아 조사보고서·등급평가 PDF를 받고 PR `data: OPIS 신규 사건 N건 수집 (<날짜>)`을 연다 | 실행 요약에 `신규 N건`·제외 사유별 건수 |
| ② 수집 PR 병합 | 담당자 | PR 본문 체크리스트: 안전문화결여_등급상향 열 채우기(등급평가 PDF의 "안전문화 결여" 확인 → `1`/`0` → `npm run gen:events && npm run gen:seed` → 커밋), PDF 2종이 맞는 사건인지, CI 통과 | 병합 후 라이브러리·도감에 사건 표시(배포 후) |
| ③ 콘텐츠 작성 | Claude Code | 원문을 읽고 `content/authored/<사건>/`(구조화 + 3직무 시나리오) 작성 → `python -m pipeline.authored <사건> --strict` 규칙 문제·경고 0 → `docs/11` 3절에 검수 확인사항 → PR | PR CI(app·db·pipeline) |
| ④ 운영 적재 | 담당자 확인 후 | Actions → `load-authored` → `event`=`<사건>` `dry_run` 켠 채 → 미리보기 확인 → 끄고 다시 실행 | `/admin/scenarios`·`/admin/structure`에 **검수 대기** |
| ⑤ 검수·게시 | 검수자(사람) | `/admin/structure` 구조화 게시 → `/admin/scenarios` 직무별 게시 (반려 시 사유를 남기면 다음 작성에 반영) | 학습자 화면에 "✓ 사람 검수" |
| ⑥ AI 조사관(쓸 때만) | 담당자 | Actions → `chunk` → `event`=`<사건>`, `dry_run` 끄고 | 사건 상세에서 질문하면 이 사건 출처 인용 |

**등급 확정 전 사건은 어떻게 되나**
- 목록 등급이 `평가예정`(제목에 "(조사중)")인 사건은 수집하지 않습니다(요약에 `제외: eventSeqn=… (등급 평가예정)`). index.csv에 넣지 않았으므로, 등급이 확정되어 목록에 `0`·`1`·`2` 등으로 바뀐 **다음 주 실행에서 자동으로 신규로 잡힙니다.** 따로 할 일은 없습니다.
- 등급 `-`(등급 비대상, 등급평가 문서 없음)는 지금은 수집하지 않습니다(12-16 결정, 차후 검토).
- 서둘러 넣고 싶으면 Actions → `collect` → `dry_run` 켠 채 실행해 신규로 잡히는지 보고, 끄고 다시 실행하면 PR이 바로 생깁니다.

**주의**
- 수집은 eventSeqn이 index.csv에 없을 때만 받습니다. 이미 받은 사건의 PDF가 사이트에서 바뀌었거나 잘못 받은 경우(예: 2023-01-05 한빛3 등급평가, #255에서 교체)는 자동으로 다시 받지 않으므로, OPIS 상세에서 손으로 내려받아 같은 이름으로 바꾸는 PR을 냅니다.
- 등급이 확정된 뒤 사이트에서 등급이 다시 바뀌면(드묾) index.csv의 `등급` 열을 손으로 고치고 `npm run gen:events && npm run gen:seed`를 함께 커밋합니다.
- 기간의 끝은 실행 환경 날짜(UTC)라, 한국 시각 월요일 오전에 올라온 사건은 그다음 주에 잡힐 수 있습니다.
- 적재(④)는 초안·검수 대기일 뿐 학습자에게 보이지 않습니다. 게시는 사람만 합니다(AI 생성 콘텐츠는 검수 전 게시 금지). 교차 검수 통과분은 Actions → `load-passed` 승인 한 번으로 일괄 게시할 수 있습니다([docs/15](docs/15_AI교차검수.md)).

## 설계문서

| # | 문서 | 역할 |
|---|---|---|
| 01 | [문서검토](docs/01_문서검토.md) | OPIS 보고서 구조·교육 소재 분석 |
| 02 | [브레인스토밍](docs/02_브레인스토밍.md) | 교육 아이디어, 데이터 수집 기록 |
| 03 | [PRD](docs/03_PRD.md) | 제품 요구사항 (확정 사항의 기준) |
| 04 | [TRD](docs/04_TRD.md) | 기술 요구사항 (아키텍처, DB, RAG, 배포) |
| 05 | [UX/UI](docs/05_UXUI.md) | 디자인 토큰, 정보 구조, 와이어프레임 |
| 06 | [Tasklist](docs/06_tasklist.md) | 구현 작업 목록 (M0~M8) |
| 07 | [실행계획](docs/07_실행계획.md) | 스프린트별 실행 순서·확인 항목 |

자세한 문서 안내와 용어집은 [docs/README.md](docs/README.md)에 있습니다.

## 사건 데이터

- 범위: 2021-01-01 이후 OPIS 등급평가 사건 37건 (연구로 제외), PDF 74개
  - 연도별: 2021년 6건, 2022년 7건, 2023년 6건, 2024년 10건, 2025년 6건
  - 등급: 0등급 25건, 1등급 10건 (1등급은 모두 안전문화 결여로 등급 상향)
- 사건마다 두 파일
  - `_조사보고서.pdf`: 사건조사보고서
  - `_등급평가.pdf`: 등급평가 의결안건
- 파일 경로: `data/reports/<연도>/<폴더>/<파일>` (`폴더`, `파일`은 index.csv 컬럼)

### index.csv 컬럼

| 컬럼 | 설명 |
|---|---|
| 사건발생일, 시각 | 사건 발생 일시 |
| 호기 | 발전소 호기 |
| 사건명 | OPIS 사건명 |
| 등급 | INES 등급 (0 등급 / 1 등급) |
| 안전문화결여_등급상향 | 1이면 안전문화 결여로 등급 상향 |
| 안건번호 | 등급평가 의결안건 번호 |
| OPIS_eventSeqn | OPIS 사건 ID |
| 폴더 | 사건 폴더 이름 |
| 파일 | PDF 파일 이름 (`;` 구분) |
| 고장원인 | OPIS 「사고·고장 검색」 목록의 원인 칸 그대로 (`인적 오류`·`기계 결함`·`전기 결함`·`계측 결함`·`외부 영향`·`기타`). 사건 카드 칩에 표시. 구조화 원인마다 붙는 원인유형 태그(CAUSE_TAGS)와는 다른 값 |

인코딩은 UTF-8 (BOM 포함, 엑셀에서 바로 열림)입니다.

## 출처

모든 보고서는 한국원자력안전기술원(KINS) 원자력안전정보공개센터 OPIS의 공개 자료이며, 저작권은 원저작자에게 있습니다.
