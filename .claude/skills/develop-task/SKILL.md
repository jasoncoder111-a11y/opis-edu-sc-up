---
name: develop-task
description: docs/06_tasklist.md의 Task ID 하나를 문서 확인 → 계획 → 테스트·구현 → 검증 → 문서 갱신 → PR까지 진행한다
arguments: TASK_ID
disable-model-invocation: true
---

Task ID `${TASK_ID}`를 OPIS-EDU 규칙(루트 `CLAUDE.md`)대로 진행한다.

### 1. 문서 확인
- `docs/06_tasklist.md`에서 `${TASK_ID}` 행(내용·선행 작업·완료 조건)과 진행 메모를 읽는다. 없으면 멈추고 보고한다
- 관련 절을 `docs/03_PRD.md` → `04_TRD.md` → `05_UXUI.md` → `07_실행계획.md` 순으로 확인한다. **문서에 없는 기능·화면·표는 만들지 않는다**
- Next.js 코드는 `node_modules/next/dist/docs/`에서 해당 API를 먼저 확인한다(Next 16, 학습 데이터와 다를 수 있음)

### 2. 기존 코드 파악·계획
- 앱: `src/`(domain 순수 ← ports ← adapters, 조립은 `src/composition.ts`·`composition.server.ts`, 화면은 `features/`·`app/`). 파이프라인: `pipeline/`(Python). DB: `supabase/migrations/`
- 범위가 넓으면 Explore 서브에이전트로 조사한다. 계획은 짧게: 바꿀 파일, 테스트, 문서 갱신 대상
- 포트는 두 번째 구현이나 테스트 대역이 실제로 필요할 때만. DI 컨테이너·추상 클래스 계층 금지

### 3. 테스트·구현
- 브랜치 `feat/${TASK_ID}-<요약>`(main 직접 푸시 금지)
- 완료 조건을 검증하는 테스트를 함께 쓴다(domain은 Vitest 단위, DB는 `supabase/tests`, 파이프라인은 pytest). 커버리지 수치를 목표로 테스트를 늘리지 않는다
- 서로 독립인 작업(예: 마이그레이션과 화면)은 서브에이전트로 병렬 진행할 수 있다

### 4. 검증
- 앱: `npm run lint && npm test` (로컬 `npm run build`가 메모리 부족으로 멈추면 PR CI의 build·E2E로 확인)
- 파이프라인: `python -m pytest pipeline`
- 실패하면 고쳐서 다시. 3회 시도해도 안 되면 멈추고 미충족 조건과 원인을 보고한다

### 5. 문서 갱신·PR
- `docs/06_tasklist.md`의 `${TASK_ID}` 상태(`[ ]`→`[~]`/`[x]`)와 진행 메모, 스키마·라우트·화면이 바뀌었으면 해당 문서를 **같은 PR**에서 갱신한다
- 운영 DB 변경·운영 배포는 하지 않는다(담당자 KO 확인 후). 마이그레이션은 파일과 테스트까지만
- PR을 만들고 CI(app, db, pipeline) 결과를 확인한다. 병합은 사용자 지시가 있을 때만
