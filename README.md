# OPIS-EDU

KINS [OPIS](https://opis.kins.re.kr)에 공개된 원전 사건조사보고서와 등급평가 의결안건을 활용해, 원전 종사자가 사건을 "판단해 보며" 배우는 모바일 우선 교육 시스템입니다.

## 폴더 구조

```
docs/                       설계문서 (PRD, TRD, UX/UI, Tasklist 등)
data/
  index.csv                 사건 목록 (35건)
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
scripts/        index.csv → 사건 JSON·시드 생성, DB 테스트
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

- 범위: 2021-01-01 이후 OPIS 등급평가 사건 35건 (연구로 제외), PDF 70개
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

인코딩은 UTF-8 (BOM 포함, 엑셀에서 바로 열림)입니다.

## 출처

모든 보고서는 한국원자력안전기술원(KINS) 원자력안전정보공개센터 OPIS의 공개 자료이며, 저작권은 원저작자에게 있습니다.
