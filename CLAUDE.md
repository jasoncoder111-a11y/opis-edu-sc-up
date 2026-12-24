# OPIS-EDU 개발 지침 (루트)

KINS OPIS 공개 사건보고서로 원전 종사자가 "판단해 보며" 배우는 모바일 우선 교육 웹앱.

## 문서 우선순위
- `docs/03_PRD.md` → `04_TRD.md` → `05_UXUI.md` → `06_tasklist.md` → `07_실행계획.md` 순으로 우선한다.
- 문서에 있는 기능만 정확하게 구현한다. 문서에 없는 기능·화면·테이블을 임의로 추가하지 않는다.
- 스키마·라우트·작업 상태가 바뀌면 같은 PR에서 해당 문서를 갱신한다.

## 원칙
- 오버엔지니어링 금지: 포트는 2번째 구현이나 테스트 대역이 실제로 필요할 때만 (04_TRD 14.5). DI 컨테이너·추상 클래스 계층 금지.
- SOLID·Clean Architecture: `domain`(순수) ← `ports` ← `adapters`, 조립은 `src/composition.ts` 한 곳.
- AI 생성 콘텐츠는 검수 전 게시 금지. 예시 데이터는 `예시 · 미검수`로 표기.
- 시나리오는 작성한 AI와 다른 AI의 교차 검수를 통과하면 사람이 게시할 수 있다(`docs/15`, KO 결정 12-17). 통과분은 `load-passed`의 `production` 승인 한 번으로 일괄 게시할 수 있고, 승인 없는 자동 게시는 하지 않는다(KO 결정 12-24). 화면에 `AI 교차 검수 · 전문가 미검수`로 표기하고, "사람 확인 필요" 판정은 전문가 검수 전까지 게시하지 않는다.
- 문구: 비난형 표현 금지, 사후편향 방지(장면에는 그 시점 정보만).

## 보안 (공개 저장소)
- 키·비밀번호·토큰·`.env*` 커밋 금지. 키는 Vercel 환경변수·GitHub Secrets에만.
- 외부 교육 자료(유료 교재 등)의 내용을 저장소에 옮기지 않는다.
- 서비스 롤 키·AI 키는 서버 코드(`src/app/api`, `src/adapters`)에서만 사용.

## 작업 흐름
- 브랜치 `feat/<TaskID>-<요약>`, main 직접 푸시 금지, PR로 병합.
- 커밋 전: `npm run lint && npm test && npm run build` (앱 폴더 기준).
- 운영 배포·운영 DB 변경은 담당자(KO) 확인 후.

## 구조
```
docs/       설계문서
data/       OPIS 원천 (index.csv, reports/)
src/        Next.js 앱 (app/, domain/, ports/, adapters/, content-types/, features/)
supabase/   migrations/, seed.sql, tests/
pipeline/   Python 배치 (스프린트 2)
```
