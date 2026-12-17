# src/ 작업 지침

- 고정 스택: Next.js 16 App Router(cacheComponents) + TypeScript + Tailwind v4 + Pretendard. 다른 UI·상태 라이브러리를 임의로 추가하지 않는다.
- Next.js 16은 이전 버전과 다르다. API를 쓰기 전에 `node_modules/next/dist/docs/`를 확인한다 (AGENTS.md).
- 지침(03_PRD·04_TRD·05_UXUI·06_tasklist)에 있는 기능만 정확하게 구현한다. 오버엔지니어링 금지.
- 의존 방향: `app → features → content-types/domain`, 외부 서비스는 `ports`(인터페이스) 뒤 `adapters`에만. 조립은 `composition.ts` 한 곳.
- `domain/`은 순수 함수·타입만 (React·Next·fetch 금지). 규칙을 바꾸면 같은 폴더의 `*.test.ts`부터 고친다.
- `app/` 라우트는 얇게: 데이터 읽기 → feature 컴포넌트에 전달.
- 디자인 토큰은 `app/globals.css`(05_UXUI 2절)만 사용. 색 값을 컴포넌트에 직접 쓰지 않는다.
- 사람 검수 전 콘텐츠는 반드시 `SampleLabel`을 함께 표시한다: 시나리오는 `isHumanReviewed(s)`가 false(예시 `isSample`, 사람 게시 `reviewedAt` 없음)일 때, 그림 등 그 밖은 `qa_status != passed`일 때. 표시는 `ContentLabel`로. 게시한 시나리오도 전문가 검수 전이면 "AI 교차 검수 · 전문가 미검수"로 표시한다(docs/15).
- 문구: 친근한 존댓말, 비난 금지, 사후편향 금지 (장면에는 그 시점 정보만).
- 서비스 롤·AI 키는 `app/api`·`adapters`의 서버 코드에서만 읽는다. 클라이언트 번들에 들어가면 안 된다.
- 완료 전: `npm run lint && npm run typecheck && npm test && npm run build` (DB 변경 시 `npm run db:test`, 화면 흐름 변경 시 `npm run e2e`).
