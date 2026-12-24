# 04. TRD: OPIS-EDU 기술 요구사항

- 버전: v0.13 (2026-12-18, PWA 서비스 워커·오프라인 저장·끄기 스위치 — T3.12, 10·11절) · v0.12 (2026-12-16, 첫 실행 흐름 `/onboarding/trial`·사용법 `/me/settings/guide`, 진도 스냅샷 `guide`) · v0.11 (2026-12-16, 노형/발전소 선택 열 마이그레이션 025 — T3.16) · v0.10 (2026-12-16, 발전소 기준표·노형/발전소 선택 저장 설계 — 13_노형별학습)
- 근거: 03_PRD.md v0.6
- 하위 문서: 05_UXUI.md v0.2, 06_tasklist.md v0.5
- 전제: GitHub + Supabase + Vercel, **무료 플랜 우선**, 파일럿 약 20명, 인터넷 환경 우선(사내망 AI 엔드포인트도 등록 가능)

---

## 1. 아키텍처 개요

```
[사용자 모바일/PC 브라우저 (PWA)]
          │ HTTPS
[Vercel: Next.js 앱]  ── 서버 라우트(/api/*) ──▶ [AI 제공자: OpenRouter 등 / 사내망 엔드포인트]
          │ supabase-js (RLS 적용)
[Supabase]
  ├─ Auth (매직링크, 초대, 도메인 제한)
  ├─ Postgres (+ pgvector, pg_trgm)
  ├─ Storage (PDF, 추출 이미지)
  └─ Vault (AI API 키 암호화)

[GitHub]
  ├─ 코드 저장소, PR, Vercel 자동 배포
  └─ GitHub Actions: OPIS 수집 · PDF 처리 · AI 사전 생성 · DB 마이그레이션 · 백업 · Supabase 휴면 방지 핑 (cron)
```

- **원칙**: 무거운 작업(수집, PDF 파싱, AI 사전 생성)은 GitHub Actions에서 배치로 처리하고, 앱은 저장된 결과만 읽는다. 실시간 AI는 RAG Q&A만 (보조).
- 무료 한도·요금 수치는 2026-12 확인 기준이며, 구현 착수 시 각 서비스 공식 문서로 재확인한다.

## 2. 기술 스택

| 영역 | 선택 | 이유 |
|---|---|---|
| 프론트/서버 | Next.js (App Router) + TypeScript | Vercel 최적, 서버 라우트로 AI 키 보호 |
| UI | Tailwind CSS + shadcn/ui | 모바일 우선 반응형, 빠른 개발 |
| PWA | 손으로 쓴 서비스 워커 `public/sw.js` (플러그인 없음, T3.12) | 홈화면 설치, 최근 콘텐츠 오프라인 캐시. 저장 대상이 화면 2종뿐이라 next-pwa·Serwist 대신 작은 파일 하나로 둔다(14.5 오버엔지니어링 금지) |
| 상태/데이터 | TanStack Query + supabase-js | 캐시, 낙관적 업데이트 |
| DB | Supabase Postgres + pgvector + pg_trgm | 관계형 + 벡터·키워드 하이브리드 검색 |
| 인증 | Supabase Auth (매직링크) | 무료, 비밀번호 관리 불필요 |
| 파일 | Supabase Storage | PDF·이미지, RLS 정책 |
| 배치 | GitHub Actions (Python 3.12) | 무료 분 단위 실행, 크론 |
| PDF 처리 | PyMuPDF(fitz) + pdfplumber | 텍스트·표·이미지 추출 |
| AI 호출 | OpenAI 호환 REST (fetch / openai SDK, baseURL 교체) | OpenRouter·사내망(vLLM, Ollama 등) 공통 |
| 메일 | 무료 SMTP(Brevo, Resend 등) | Supabase 기본 SMTP는 시간당 2통·팀원만 수신 가능 |

### 2-1. 사용 도구·서비스 선언
| 구분 | 도구/서비스 | 용도 | 플랜 |
|---|---|---|---|
| 코드·CI | GitHub, GitHub Actions | 저장소, 배치(수집·파싱·생성·핑·백업) | Free |
| 호스팅 | Vercel | Next.js 웹앱 | Hobby |
| 백엔드 | Supabase (Postgres, Auth, Storage, Vault, pgvector) | DB·인증·파일·키 보관·벡터검색 | Free |
| 메일 | 무료 SMTP (Brevo 등, 구현 시 확정) | 매직링크 | Free |
| AI 게이트웨이 | OpenRouter | 생성·평가·RAG·비전·임베딩 | 무료 모델 (충전 계정, 일 1,000회) |
| 임베딩 | nvidia/nemotron-3.5-embed-1b:free (대체 baai/bge-m3) | 한국어 검색 | 무료 / 저가 |
| 생성·평가 모델 | OpenRouter 무료 LLM 중 구현 시 선정, 생성·평가는 서로 다른 모델 | 콘텐츠 생성·검수루프 | 무료 |
| PDF 처리 | PyMuPDF, pdfplumber | 텍스트·이미지 추출 | 오픈소스 |
| 원천 데이터 | KINS OPIS (opis.kins.re.kr) | 사건조사보고서·의결안건 | 공개 자료 |

### 2-2. AI 출처 메타데이터 (도구사용 선언 구현)
```sql
ai_provenance(id, target_type, target_id, model, profile_id, purpose,
              source_refs jsonb,        -- [{document_id, page, chunk_id}]
              prompt_version text, generated_at timestamptz,
              qa_iterations int, qa_scores jsonb, review_status text, reviewed_by_role text)
```
- 모든 생성 콘텐츠·RAG 답변 저장 시 1행 기록 (RAG 답변은 `rag_cache`와 연결)
- `review_status`·`reviewed_by_role`은 `reviews` 테이블(4절)의 최신 결정을 반영
- API: `GET /api/provenance/:type/:id` → UI의 ⓘ 패널
  > **구현 메모 (2026-12-15, T3.9)**: API 라우트 대신 서버 컴포넌트가 `ProvenanceReader`(`adapters/supabase/provenance.ts`)로 직접 읽어 ⓘ 패널(`ProvenanceSheet`)에 넘긴다.
  > 로그인 세션 + 기존 RLS(`ai_provenance_read`) 그대로, 표·정책 변경 없음. 게시된 시나리오(`status='published'`)·게시 구조화 행이 있는 게시 사건(`event_structure`)일 때만 읽는다.
  > **RLS 조이기 (020, T8.4)**: `ai_provenance_read`가 로그인 사용자 전체 읽기(`using (true)`)라 초안 출처까지 보였다. 020부터 학습자는 위와 같은 규칙의 행만 읽는다 — `scenario`는 게시 사건의 게시 시나리오, `event_structure`는 게시 사건이면서 구조화 네 표(timeline_items·causes·actions·lessons) 중 하나라도 게시 행이 있을 때. 스태프(`is_staff()`)는 전체를 읽는다(검수 화면). 정책의 사건별 확인용으로 네 표에 `event_id` 인덱스를 더했다. 적재(`pipeline/load.py`)는 DB 소유자 연결이라 영향 없음
  > 점수는 `ai_provenance.qa_scores`(최종 회차)만 쓰고 `qa_runs`(스태프 전용)는 학습자에게 열지 않는다. `review_status`는 비어 있어 검수 상태는 `scenarios.reviewed_at`·`qa_status`로 표시한다.

## 3. 무료 플랜 제약과 대응

| 서비스 | 무료 한도(확인 2026-12) | 영향 | 대응 |
|---|---|---|---|
| Supabase Free | MAU 5만, DB 500MB, 파일 1GB, 이그레스 5GB, 프로젝트 2개, **7일 미사용 시 일시정지** | 파일럿 20명은 충분 | GitHub Actions 크론으로 매일 핑. PDF는 35건(약 87MB)만 저장, 전체 기간 확장 시 이미지 압축·PDF 외부 보관 검토 |
| Supabase Auth 메일 | 기본 SMTP 시간당 2통 | 매직링크 발송 불가 수준 | 무료 SMTP 연결(시간당 30통으로 상향) |
| Vercel Hobby | 함수 최대 300초, 일 배포 100회, 1시간 로그 | 기능상 충분 | **개인·비상업용 정책** → 기관 공식 운영 시 Pro($20/월) 전환 필요성 검토 |
| OpenRouter `:free` | 분당 20회, **일 1,000회** (10크레딧 이상 충전 계정, 적용 중) | 파일럿 20명 실시간 RAG에 충분 | 사전 생성은 Actions에서 분당 20회 이하로 분산, 임베딩은 배열 입력으로 묶어 호출 수 절감, RAG 응답 캐시 + 대체 프로필 |
| GitHub Actions | 공개 저장소 무제한, 비공개 월 2,000분 | 배치 충분 | 작업 단위 분할 |

## 4. 데이터 모델 (Postgres)

```sql
-- 사용자
profiles(id uuid PK=auth.users.id, display_name, job_mode text check in ('operator','maintenance','other'),
         team_id, role text check in ('learner','reviewer','admin') default 'learner', created_at,
         league_opt_in bool default false,                                  -- 팀 순위에 내 이름 보이기 (013)
         plant_focus_kind text null check in ('reactor','plant'),            -- (025, T3.16) 학습자 노형/발전소 선택. 둘 다 null = 선택 안 함
         plant_focus_key text null)                                          --   키 값은 domain/plant.ts 기준표가 검사(13_노형별학습 5.2)
teams(id, name, plant, weekly_goal int null)                              -- 비우면 앱 기본 목표 (013)
weekly_activity(user_id, week_start date(월), xp, scenario_ids text[], daily_days, last_daily_on, xp_mark, updated_at)
  -- PK(user_id, week_start). learner_progress 저장 트리거만 쓴다. 본인만 읽음. 8주 보존 (013)
invitations(email text PK check (email = lower(email)), role text check in ('learner','reviewer','admin') default 'learner',
            invited_by uuid → auth.users, created_at, accepted_at)          -- 관리자 초대 (T1.7)
allowed_email_domains(domain text PK check (domain = lower(domain)), created_at)  -- 허용 메일 도메인 (처음엔 비어 있음)

-- 사건 원천
events(id, opis_event_seqn int unique, source_folder text unique, event_date date, event_time time, unit text, reactor_type text,
       title text, ines_grade int, safety_culture_upgrade bool, report_no text, agenda_no text, report_basis text,
       status text check in ('draft','review','published'), created_at)
  -- reactor_type = 원문 표지 "원자로형" 칸 그대로(정규화 안 함, 표시용). 학습용 노형(분류)·발전소·설비용량·운영허가일은 DB에 두지 않고
  --   src/domain/plant.ts 기준표에서 unit으로 계산한다. 값의 출처(OPIS 국내 원전 운영 현황·원문 표지·공개 보도)와 확인 상태는 13_노형별학습 4절 표
documents(id, event_id FK, kind text check in ('investigation','grade'), storage_path, page_count, sha256)
chunks(id, document_id FK, page int, section text, content text, embedding vector(1024), embedding_model text, tsv tsvector)
figures(id, event_id FK, document_id FK, page int, figure_no text, caption text, storage_path,
        equipment_tags text[], ai_description text)

-- 구조화 콘텐츠
timeline_items(id, event_id, seq, occurred_at timestamptz, actor, description, is_decision_point bool, source_page)
  -- 시각 형식(파이프라인 time_label): HH:MM | HH:MM:SS, 범위 A~B(양쪽 각각 초 선택). occurred_at = 시작 시각(초 포함, 없으면 :00).
  -- 화면은 초가 00이 아니면 HH:MM:SS로 보인다(tabular-nums). 정렬은 초까지(20:55:50 > 20:55). DB 제약 없음 → 마이그레이션 없음
causes(id, event_id, level text check in ('direct','contributing','root'), description,
       analyst text check in ('operator','kins'), cause_tags text[], source_page)
actions(id, event_id, term text check in ('short','long'), description, due_text)
lessons(id, event_id, text, cause_tags text[], job_modes text[])

-- 시뮬레이션
scenarios(id, event_id, job_mode, title, summary, difficulty int, status, version int)
scenes(id, scenario_id, seq, clock_label, narrative, question text, visible_info jsonb, figure_ids uuid[])
choices(id, scene_id, label, is_best bool, outcome_text, why_plausible text, missed_cues text,
        correct_action text, citations jsonb)  -- [{document_id, page}]

-- 학습 기록·게이미피케이션
attempts(id, user_id, scenario_id, started_at, finished_at, score int)
answers(id, attempt_id, choice_id, answered_at)
notes(id, user_id, event_id, scene_id, kind text check in ('mistake','memo'), body)   -- 오답·함정 노트
collection(user_id, event_id, card_rarity text, acquired_at)                          -- 사건 도감
badges(id, code, name, cause_tag, rule jsonb); user_badges(user_id, badge_id, earned_at)
-- ↑ 현재(T5.3) 레벨·배지는 learner_progress 스냅샷(completedScenarios·missedScenes)과 장면 causeTags에서
--   계산만 하고 DB에 쓰지 않는다 (src/domain/gamification/level.ts·badges.ts). 두 표는 나중 정규화용으로 남겨 둔다.
xp_ledger(id, user_id, amount, reason, ref_id, created_at)
streaks(user_id, current int, best int, last_active date, rest_tokens int)
seasons(id, name, starts_on, ends_on); season_progress(user_id, season_id, progress int)
recommendations(id, from_user, to_user, event_id, message, created_at)

-- AI 설정
ai_profiles(id, name, provider_type text check in ('external','internal'), base_url, model,
            purpose text[] check (purpose <@ array['generate','evaluate','rag','embedding','vision']),
            priority int, vault_secret_id uuid, daily_limit int, enabled bool)
  -- 024(T6.4): 키 값은 Vault(vault.secrets)에만, 표에는 vault_secret_id만. 로그인 사용자는 vault_secret_id 열을 직접 쓰지 못한다(열 권한).
  --   set_ai_profile_key(profile, key) 관리자만·반환 없음 / ai_profile_key(profile) service_role만(키 반환) / 프로필 삭제 시 트리거가 Vault 비밀도 삭제
ai_call_logs(id, profile_id, purpose, status, latency_ms, tokens_in, tokens_out, error, created_at)
rag_cache(question_hash, event_id, answer, citations jsonb, created_at)
  -- 키 unique nulls not distinct (question_hash, event_id) — 사건 없이 물은 질문도 캐시 (015). service_role만:
  -- rag_cache_get·rag_cache_put 함수로 읽고 쓴다. question_hash = sha256(공백 정리·소문자 질문), citations = 답변 문장 배열(인용마다 사건·문서·쪽, 017)
  -- [{text, citations:[{n, documentKind, page}]}]. 검수자·관리자 답변은 저장 안 함, 게시 사건이 게시 취소되면 전체 비움
rag_usage(user_id, day date(서울), count int 0~20, updated_at)
  -- PK(user_id, day). RAG 일일 한도 (015). 직접 읽기·쓰기 없음, rag_use()·rag_remaining()(security definer, 본인만)로만. 7일 보존

-- 검수 (반려 사유는 reason_code·comment로 기록하고 AI 검수루프 refine 입력으로 사용)
reviews(id, target_type, target_id, reviewer_id, decision text check in ('approve','request_changes','unpublish','edit'),
        reason_code text, comment, created_at)   -- 'unpublish'는 마이그레이션 012, 'edit'(검수 화면에서 내용 고침)은 023에서 추가.
  -- edit 행: target은 시나리오('scenario') 또는 사건 구조화('event_structure'), reason_code='표.열', comment={"id","before","after"} JSON 글자.
  -- 반려 재생성(pipeline/feedback.py, request_changes만)·재적재 승인 판정(pipeline/load.py, approve만)은 edit을 읽지 않는다

-- AI 검수루프·출처·신고: ai_provenance(2-2절), qa_runs·content_reports(6-1절)
```

- 집계: `scene_choice_stats(scene_id)` 함수(동료 선택 비율, 로그인 사용자만), `user_mastery` 뷰(원인유형별 진척)
- 팀 리그(T5.6, 013): `my_team_week()`(내 팀 이번 주 합계 + 내 값, 팀원 개인 값 없음), `my_team_ranking()`(이름 공개한 내 팀원 중 이번 주 XP>0만: 이름·XP·is_me), `set_member_team(user, team)`(관리자만). 셋 다 security definer·`search_path=''`, 비로그인 실행 불가.
  원천 선택: 진도 스냅샷(jsonb)에는 주별 시각이 없어 함수로 다시 계산할 수 없다 → 저장 트리거 `record_weekly_activity()`가 직전 스냅샷과의 증가분만 사용자·주 1행에 더한다(별도 이벤트 로그 없음, 클라이언트 코드 변경 없음). 스냅샷은 클라이언트가 쓰므로 위조 가능 — 저장 1회 상한(XP 500·시나리오 10)으로 사고 피해만 줄이고, 학습 기록을 서버가 쓰는 정규 표로 옮길 때 원천을 바꾼다. 집계 실패는 진도 저장을 막지 않는다(경고만).
- 콘텐츠 테이블(scenarios, scenes, choices, lessons, figures 등) 공통 컬럼: `status`(draft/review/published), `qa_status`, `qa_iterations` (6-1절)

## 5. 보안·권한 (RLS)

| 테이블 | learner | reviewer | admin |
|---|---|---|---|
| events/scenarios 등 콘텐츠 | `status='published'`만 읽기 | 전체 읽기, 내용 편집. 게시 상태는 검수 함수로만(021) | 전체 읽기, 내용 편집. 게시 상태는 검수 함수로만, 사건(events) 상태만 직접 변경+기록(021) |
| attempts/answers/notes/streaks 등 | 본인 행만 | 본인 | 전체 읽기 |
| ai_profiles | 접근 불가 | 접근 불가 | 전체 (키는 Vault에만, 클라이언트 반환 금지). `vault_secret_id` 직접 쓰기 불가, 키는 `set_ai_profile_key`로만(024) |
| weekly_activity (팀 리그) | 본인 행 읽기만(쓰기는 트리거) | 본인 | 본인 (관리자도 학습자와 같음) |
| 팀 합계·이름 공개 팀원 | `my_team_week()`·`my_team_ranking()`으로 내 팀만 | 같음 | 같음 (`set_member_team`으로 소속 지정) |
| documents/figures Storage | 게시된 사건만 서명 URL | 전체 | 전체 |
| mascot Storage (웅찌, 022) | 로그인 사용자 읽기만(`/api/mascot/[name]`이 사용자 세션으로 내려받음). 비로그인 불가 | 같음 | 같음 (업로드는 담당자가 대시보드에서, 쓰기 정책 없음) |
| ai_provenance (AI 출처, 020) | 게시 대상(게시 시나리오·게시 구조화가 있는 게시 사건)의 출처만 읽기 | 전체 읽기 | 전체 읽기 (쓰기는 적재·service_role만) |
| figures (그림 검수, 020) | 게시 사건의 게시 그림만 읽기 | 전체 읽기, 쓰기 불가 | 전체 읽기, 상태 변경(`/admin/figures`). 넣기·지우기는 가져오기(service_role)만 |

- 가입: 관리자 초대 + 허용 도메인 검사(Auth Hook 또는 가입 트리거) → auth.users BEFORE INSERT 트리거 `check_signup_allowed()`로 구현: 초대 메일(`invitations`) 또는 허용 도메인(`allowed_email_domains`)일 때만 계정 생성, `handle_new_user()`가 초대 역할을 profiles에 넣고 `accepted_at` 기록. 두 표는 admin만 읽고 쓴다(RLS). 로그인 화면은 막힌 가입·없는 계정을 구분해 알리지 않는다
- 프로필 열 권한(013): 학습자는 `display_name`·`job_mode`·`league_opt_in`만 바꾼다. `team_id`는 관리자(`set_member_team`)·서버만 — 아무 팀에나 들어가 이름을 보는 것을 막는다. 팀이 바뀌면 트리거가 `league_opt_in`을 끈다
- 노형/발전소 선택 열(T3.16, 025 `20261212000025_plant_focus.sql` — 운영 적용은 KO, 시험 `90_plant_focus.test.sql`): `plant_focus_kind`·`plant_focus_key`를 학습자 열 권한에 더한다(본인 행만, 기존 `profiles_read_own`·`profiles_update_own` 정책 그대로). 두 열은 함께 null이거나 함께 값(check), 키는 `^[a-z0-9:,가-힣-]{1,80}$` 길이·글자 제한만 DB에서, 기준표에 있는 키인지는 앱(`domain/plant.ts`)이 검사한다(발전소 표가 바뀌어도 마이그레이션 없음). 원천은 `learner_progress.data.plantFocus`이고 `profiles`는 `job_mode`처럼 저장 때 같이 쓰는 사본(관리자 통계·팀 기본값용). 앱은 진도 저장 뒤 `job_mode`와 두 열을 한 번에 쓰고, 025 적용 전 DB라 실패하면 서버에 기록을 남기고 `job_mode`만 다시 쓴다(선택은 진도에 있어 동작 그대로)
- 역할 변경(016): `profiles.role`은 열 권한으로 학습자·검수자가 직접 못 바꾼다(위 열 권한에 없음). 관리자만 `set_user_role(user, role)`(security definer·`search_path=''`, 비로그인 실행 불가)로 바꾸고, 마지막 관리자를 관리자가 아닌 역할로 바꾸면 거절한다(관리자 행을 잠근 뒤 셈, 잠김 방지). 화면은 `/admin/users`(가입한 사용자 표시 이름·이메일·역할·가입일). 별도 변경 기록 표는 없다
- 사용자 목록(018): 이메일은 `auth.users`에만 있어 `profiles`로는 못 읽는다. 관리자만 `admin_list_users()`(security definer·`search_path=''`, 관리자가 아니면 42501, 비로그인 실행 불가)로 id·이메일·표시 이름·역할·가입일 다섯 열만 읽는다(`auth.users`의 다른 열은 내보내지 않음, 서비스 롤 키 미사용). 이메일은 개인정보라 서버 기록에 남기지 않고 관리자 화면에만 그린다. 018 적용 전 DB에서는 이메일 없이 `profiles`(RLS: 관리자는 전체)로 목록을 읽는다
- 웅찌 버킷(022, T10.3): 캐릭터 이미지는 공개 저장소에 두지 않는다(공식 페이지 "무단 복제·배포 불가"). 비공개 Storage 버킷 `mascot`(public=false, webp만, 1MB 이하)에 `storage.objects` SELECT 정책 `mascot_objects_read`(authenticated, `bucket_id='mascot'`)만 둔다. 넣기·바꾸기·지우기 정책이 없어 앱에서는 못 쓰고, 담당자가 Supabase 대시보드로 올린다
- 게시 상태 가드(021, T8.4): `*_staff_write` 갱신 정책은 스태프에게 행 전체 갱신을 허용해, 검수자가 `update scenarios set status='published'`처럼 검수 함수(`reviews` 기록)를 건너뛰고 게시할 수 있었다. 021부터 여덟 표(events·scenarios·scenes·choices·timeline_items·causes·actions·lessons)의 BEFORE UPDATE 트리거 `guard_status_change()`가 로그인 사용자 역할(`authenticated`·`anon`)로 `status`(scenarios는 `reviewed_at`도)를 바꾸면 거절한다(42501). 검수 함수 `review_scenario`(021부터 security definer)·`review_structure`(019, definer) 안의 갱신은 함수 소유자 역할이라 통과하고, 적재(DB 소유자)·서버(service_role)도 통과한다. 표시값(`set_config`) 대신 `current_user`로 가르는 것은 API 요청이 역할을 바꿀 수 없어서다. 사건 상태는 검수 함수가 없어 관리자만 직접 바꾸고, 바꿀 때마다 `reviews`에 1행(`target_type='event'`, 게시 approve·내림 unpublish·그 밖 request_changes)을 남긴다. 상태가 아닌 열의 스태프 편집은 그대로다. 같은 마이그레이션에서 009가 준 `insert`·`delete` 표 권한을 이 여덟 표에서 거뒀다(정책이 없어 원래도 RLS가 막음, 한 겹 더). 적재(`pipeline/load.py`)는 구조화 게시 행을 세기 전에 그 사건의 네 표 행을 `review_structure`와 같은 순서로 `for update` 잠가, 세고 지우는 사이에 끼어든 게시가 지워지지 않게 한다
- 학습자 사건 메타데이터(T3.4·T6.2): 사건 목록·상세·홈·도감·시뮬레이션의 사건 값은 저장소 `data/index.csv`(빌드 때 `src/generated/events.json`) 위에, Supabase 모드에서 `events` 표의 관리자 보정 값(`safety_culture_upgrade`)을 덮어쓴다(`withEventCorrections`, 조립 `learnerEvents`). 보정 대상은 안전문화 결여 상향 여부 하나이고 제목·등급 등 원천 값은 index.csv 그대로다. 고장원인(`failureCause`, index.csv 마지막 열 `고장원인` = OPIS 목록 원인 칸 그대로, 12-16)도 index.csv에서만 오고 DB `events` 표에는 열이 없다(학습자 화면이 저장소 값을 쓰므로 마이그레이션 없음, 관리자 사건 목록은 DB라 고장원인 칩이 없다). 사건 하나에 값 하나인 고장원인은 구조화 원인마다 붙는 원인유형 태그(CAUSE_TAGS)와 다른 개념이다. 사건 목록 자체는 저장소 그대로라 학습자에게 보이는 사건은 바뀌지 않는다(DB에 없거나 게시 전인 사건도 저장소 값으로 계속 보임). 읽는 것은 `status='published'` 행의 `source_folder`·`safety_culture_upgrade` 두 열뿐(학습자 RLS `events_read` 범위와 같음)이고, 쿠키 없이 서버 전용 키 `SUPABASE_SERVICE_ROLE_KEY`로 읽어 `use cache`(태그 `learner-events`, 기본 수명: 15분 재검증)로 캐시한다 — 사건 화면이 정적 셸 그대로라 홈 LCP(T8.3)에 영향이 없다. `/admin/events`에서 안전문화 보정·사건 상태를 바꾸면 서버 액션이 `updateTag('learner-events')`로 바로 비운다. 키가 없거나 읽기에 실패하면 저장소 값만 쓴다(로컬 모드도 같음)
- AI 키: Supabase Vault 저장, Next.js 서버 라우트에서 service role로만 조회
  - 구현(T6.4, 024): 키 넣기·바꾸기는 `set_ai_profile_key(p_profile_id, p_key)`(security definer·`search_path=''`, 관리자 아니면 42501, 빈 값·공백·500자 초과 22023, 없는 프로필 P0002, 반환 void). 같은 프로필의 키를 바꾸면 같은 Vault 비밀을 갱신한다. 키 읽기는 `ai_profile_key(p_profile_id)`(definer, **service_role만** 실행 — 관리자 포함 로그인 사용자·비로그인 불가). 로그인 사용자는 `vault_secret_id` 열에 insert·update 권한이 없다(다른 Vault 비밀 id를 끼워 넣어 연결 테스트로 내보내는 것을 막음). 화면은 "API 키 설정됨/없음"만 보이고 입력란은 password·미리 채우지 않음(쓰기 전용, 비우면 그대로). 시험: `supabase/tests/80_ai_profiles.test.sql`(Vault는 `00_supabase_stub.sql`의 평문 대역)
- 사내망 엔드포인트: Vercel(인터넷)에서는 접근 불가 → 사내망 배포 시에만 사용(아래 9절)

## 6. 콘텐츠 파이프라인 (GitHub Actions)

```
① collect   : OPIS 목록 → 신규 eventSeqn 감지 → 상세 → PDF 2종 다운로드 (하나로 제외)
              범위 기본 2021년~(--since). 특정 사건만 --only <eventSeqn,…> (2017~2020 인적오류 선별 8건, 12-16 KO 결정 ＋2017~2020 기계 결함 선별 5건 ＋계측 결함 4·전기 결함 1 선별 5건 ＋외부 영향 2·기타 1·기계 결함 1·전기 결함 1 선별 5건 ＋2016-12~2020 외부 영향 4·기계 결함 1 선별 5건 ＋2012~2015 인적오류 선별 5건 ＋2012년 이후 등급평가 사건 나머지 57건, 12-16)
② parse     : PyMuPDF로 쪽별 텍스트·이미지 추출, 섹션 분할(1. 개요 / 2. 사건경위 / 3.x …)
③ chunk     : 섹션·쪽 단위 500~800자 청크, 임베딩 생성, tsvector 생성
④ structure : LLM(generate 프로필)으로 메타·타임라인·원인·조치·교훈 JSON 추출 (JSON 스키마 검증)
⑤ author    : 직무 모드별 시나리오·장면·선택지·해설 초안, 그림 캡션(vision 프로필)
⑤' qa-loop  : 생성 → 평가 → 개선 → 재생성 (6-1절)
⑥ upload    : Supabase에 status='review'로 저장 (루프 점수·플래그 포함)
⑦ review    : 관리자 화면에서 2인 승인 → published / 반려 시 사유와 함께 ⑤'로 재진입
```

> **구현 메모 (2026-12-13, T2.14·T6.3)**
> - ⑥은 `python -m pipeline.load pipeline/out/<사건>`(`process.yml`에서 Secret `SUPABASE_DB_URL`이 있을 때). DB 소유자 연결이라 RLS를 타지 않는다.
>   상태: AI 통과·미달(`needs_attention`) 모두 `status='review'`, 그 밖 `draft`. **통과선은 그대로** 두고, 미달 초안도 버리지 않고 사람 검수로 넘긴다(결정 12-13).
>   재적재: 같은 사건·직무에 게시 승인 이력 없는 미게시 행이 있으면 제자리 교체(id·version·반려 기록 유지), 없으면 새 행 `version+1`. 게시본·게시 이력 행은 건드리지 않는다.
>   구조화(타임라인·원인·조치·교훈)는 표별로 그 사건의 게시 행이 있으면 건너뛰고, `events`는 빈 열만 채운다.
>   구조화의 `qa_runs`·`ai_provenance`(`event_structure`, 사건당 한 벌)는 네 표 중 하나라도 게시 행이 있으면 교체하지 않는다(게시 내용의 출처 보호).
> - ⑦은 `/admin/scenarios`(검수자·관리자). DB 함수 `review_scenario(id, 'publish'|'send_back'|'unpublish', note)`(012는 security invoker였고 021부터 security definer·`search_path=''`, 스태프가 아니면 42501)가
>   시나리오·장면·선택지 상태와 `reviews` 1행을 한 트랜잭션으로 바꾼다. 게시 = `reviewed_at` 기록(학습자 "AI 교차 검수 · 전문가 미검수" 표시 근거(12-17), `qa_status`는 AI 결과로 유지),
>   새 버전 게시 시 같은 사건·직무의 이전 게시본은 draft로 내린다. 반려는 사유 필수(`reviews.comment` → 다음 refine 입력 예정). 지금은 1인 게시, 2인 승인은 남음.
> - 구조화(타임라인·원인·조치·교훈)는 `/admin/structure`(검수자·관리자, 1인 게시). DB 함수 `review_structure(event_id, 'publish'|'unpublish')`(019, security definer·`search_path=''`,
>   스태프가 아니면 42501·비로그인 실행 불가, 잘못된 입력 22023)가 그 사건의 네 표 행을 잠근 뒤(`for update`, 동시 게시는 차례로) 상태와 `reviews` 1행(`target_type='event_structure'`, approve·unpublish)을
>   한 트랜잭션으로 바꾸고 바뀐 행 수를 돌려준다. 게시 = draft/review → published, 내리기 = published → review. 바뀐 행이 없으면 기록하지 않는다.
>   중간에 실패하면 아무것도 바뀌지 않는다(일부 표만 게시돼 옛 출처 아래 새 내용이 섞이는 일 방지). 019 적용 전 DB에서는 게시·내리기가 실패로 끝나고 아무것도 바꾸지 않는다(배포 전 019 적용 필요).
> - 내용 고치기(T6.3, 023): 검수 화면 우측에서 생성 내용 한 칸을 고치면 DB 함수 `edit_content(table, id, column, value jsonb)`(security **invoker**·`search_path=''`, 스태프가 아니면 42501·비로그인 실행 불가,
>   목록 밖 표·열 22023, 없는 행 P0002)가 그 행을 잠그고 값을 바꾼 뒤 `reviews`에 `edit` 1행(이전·새 값)을 한 트랜잭션으로 남긴다. 같은 값이면 아무것도 안 한다(false).
>   invoker라 기존 `*_staff_write` RLS·게시 상태 가드(021)가 그대로 걸린다. 고칠 수 있는 열: `scenes.narrative·question·visible_info`, `choices.label·outcome_text·why_plausible·missed_cues·correct_action·evidence·citations`,
>   `timeline_items.description·source_page`, `causes.description·source_page`, `actions.description·due_text`, `lessons.text` (앱 `domain/contentEdit.ts` `EDIT_FIELDS`와 같게). `status`·`reviewed_at`은 없다.
>   게시 중인 항목도 고칠 수 있고 학습자에게 바로 반영된다(화면에서 한 번 더 확인). 주의: 게시 승인 이력이 없는 미게시 시나리오는 재적재 때 제자리 교체되므로 고친 내용이 새 초안으로 덮인다(고친 기록은 남음).
> - 열 추가(012): `scenarios.cause_chain·lessons·reviewed_at`, `choices.seq·evidence`, `qa_runs.generator_model·evaluator_model·rule_problems·warnings·details`, `ai_provenance.profile_name·models_used`.

> **직접 작성 경로 (2026-12-15, KO 결정)**: 무료 모델 생성(④⑤⑤') 대신 Claude(Claude Code)가 보고서 PDF를 읽고 구조화·시나리오를 **직접 작성**할 수 있다.
> 원본은 `content/authored/<사건>/`(`structured.json` = StructuredEvent, `scenarios/<직무>.json` = AuthorDraft: 장면 `asOfSeq`·선택지 `evidence` 포함, 선택 `author.json`의 `model`)에 커밋한다.
> `python -m pipeline.authored <사건>`이 ②parse 후 run.py와 **같은 규칙·경고**(`qa/rules.py`, 원천 메타 일치 포함)로 검사하고, 규칙 문제가 있으면 아무것도 쓰지 않는다(`--strict`면 경고도 실패).
> 통과하면 run.py와 같은 모양의 `pipeline/out/<사건>/`을 써서 ⑥ `pipeline.load`가 그대로 적재한다. 입력은 고치지 않는다(정규화·인용 보정 없음).
> `qa_status=passed`는 "규칙 검사 통과, 평가 모델 없음"을 뜻하고 `qa_runs.feedback`에 그렇게 적는다. 출처(`ai_provenance.model`·`qa_runs.generator_model`)는 작성 모델(기본 `anthropic/claude-opus-5-5 (Claude Code)`), `profile_name`은 `authored`, `prompt_version`은 원본 파일 해시.
> 화면 구분(12-15): `qa_status` 값은 늘리지 않는다(마이그레이션 없음). 검수 화면은 마지막 `qa_runs` 회차의 `details.generator_profile = 'authored'`이고 `evaluator_model`이 비어 있으면 `qa_status=passed`를 "AI 검수 통과" 대신 **"Claude 작성 · 규칙 통과"**로 표시한다(`domain/scenarioReview.ts` `qaBadge`). `--second-opinion`으로 평가 모델이 채점했으면 `qa_status` 그대로. 학습자 ⓘ 패널은 `ai_provenance.profile_name = 'authored'`로 같은 구분을 한다. 학습자 "사람 검수" 표시(`reviewed_at`)·적재 상태(`review`)는 무료 모델 경로와 같다.
> AI 작성물이므로 적재는 `status='review'`까지이고 게시는 사람만 한다(교차 검수 통과분은 `load-passed.yml` 승인 1번으로 일괄 게시, 12-24). `--second-opinion fake|openrouter`(기본 끔, CI 미사용)는 기존 평가 프롬프트·루브릭으로 1회 채점해 미달이면 `needs_attention`.
> 워크플로 `load-authored.yml`(수동, `event`·`dry_run` 기본 켬).

### 6-1. AI 검수루프

```
generate ──▶ evaluate ──(통과)──▶ 사람 검수 대기열 ──(승인)──▶ published
   ▲            │(미달)                    │(반려 + 사유)
   └── refine ◀─┘◀─────────────────────────┘
   최대 3회 → 초과 시 needs_attention 플래그로 사람에게
```

- **평가 루브릭** (각 1~5점, JSON 출력)
  | 항목 | 기준 | 통과선 |
  |---|---|---|
  | 근거 인용 | 모든 사실 문장에 source_page, 실제 청크에 존재 | 5 (필수) |
  | 원문 일치 | 수치·시각·기기태그가 원문과 일치 | 5 (필수) |
  | 사후편향 방지 | 장면에 미래 정보 누출 없음, "왜 그럴듯했나" 포함 | ≥4 |
  | 직무 적합성 | 선택한 직무 모드 관점의 결정인지 | ≥4 |
  | 선택지 품질 | 오답도 그럴듯함, 정답이 하나로 명확 | ≥4 |
  | 문체 | 짧은 문장, 비난 표현 없음 | ≥4 |
- **규칙 기반 사전 검사** (LLM 호출 전, 무료): JSON 스키마, 인용 쪽 존재 여부, 원문 숫자 대조(정규식), 금칙어(비난 표현). 타임라인 시각(범위면 시작)은 인용 쪽 원문에 **적힌 그대로**(초까지 적었으면 초까지, `20:55:50`) 있어야 한다 → 실패 시 LLM 평가 없이 바로 refine
- **평가자 분리**: 생성 모델과 다른 무료 모델을 평가 프로필로 지정 권장 (자기 평가 편향 감소). AI 프로필 용도에 `evaluate` 추가
- **refine 입력**: 원본 초안 + 평가 JSON(낮은 항목·이유) + 관련 원문 청크 + (있으면) 사람 반려 사유
- **한도 관리** (OpenRouter 무료 일 1,000회, 분당 20회)
  - 사건 1건 ≈ 생성 6~10회 + 평가 6~10회 + 재생성 평균 1회 → 약 20~30회
  - 배치는 하루 최대 20건, 분당 15회 이하로 스로틀, RAG용 여유 200회/일 확보
  - 429 응답 시 지수 백오프, 일일 한도 도달 시 다음 실행으로 이어서 처리(체크포인트)
- **저장**
  ```sql
  qa_runs(id, target_type, target_id, iteration int, generator_profile, evaluator_profile,
          scores jsonb, feedback text, passed bool, created_at,
          generator_model, evaluator_model, rule_problems jsonb, warnings jsonb, details jsonb)  -- 뒤 5개는 012
  -- 콘텐츠 테이블 공통 컬럼: qa_status text check in ('pending','passed','needs_attention'), qa_iterations int
  content_reports(id, user_id, target_type, target_id, reason, created_at)                 -- 학습자 신고
  ```
- 반려 사유는 `reviews.reason_code`·`comment`(4절)에서 읽어 refine 입력으로 사용
- **학습자 신호** (P2): 장면 정답률 10% 미만 또는 95% 초과, 신고 3건 이상 → `needs_attention`으로 재검토 대기열 등록 (주 1회 Actions)
- **검수 화면**: 회차별 점수 변화, 마지막 평가 피드백, 원문 대조 하이라이트 표시

### 6-2. 워크플로·운영 규칙

| 워크플로 | 주기 | 내용 |
|---|---|---|
| `collect.yml` | 주 1회 (월 09:00 KST) + 수동 | ① collect(T2.13). 신규가 없으면 "신규 없음"으로 끝. 신규가 있으면 `collect/<날짜>` 브랜치에 PDF·`index.csv`·`events.json`·`seed.sql`을 커밋하고 main으로 PR(GITHUB_TOKEN, 병합은 사람이 안전문화 결여 열을 채운 뒤). 수동 실행은 `dry_run`(기본 켬: 목록만). 사건 수를 세는 테스트는 index.csv·seed에서 직접 세므로 고치지 않는다 |
| `process.yml` | 수동 / 신규 사건 시 | ②~⑥ |
| `load-authored.yml` | 수동 | 직접 작성 콘텐츠(`content/authored/<사건>/`) 규칙 검사 → ⑥ 적재. 입력 `event`·`dry_run`(기본 켬: 검사·적재 미리보기만). AI 호출 없음 |
| `chunk.yml` | 수동 | ③ 중 청크·임베딩 적재(T2.6). 입력 `event`(사건 ID 또는 `all`)·`dry_run`(기본 켬: 청크 수만 확인). 임베딩 모델은 7절 채택 모델 고정 |
| `keepalive.yml` | 매일 | Supabase 휴면 방지 핑 (운영·스테이징) |
| `backup.yml` | 주 1회 | `pg_dump`(public 스키마) → gpg 암호화 아티팩트 30일 보관 (11절) |
| `migrate.yml` | 수동 (Environment `production` 승인) | 운영 DB에 없는 `supabase/migrations` 파일을 번호 순서대로 적용(T0.11). 입력 `dry_run`(기본 켬: 대기 파일 이름·사전 점검만)·`target`(이 버전까지)·`assume_applied_through`(기록 없이 손으로 적용한 마지막 버전). 적용 여부는 `supabase_migrations.schema_migrations`(CLI와 같은 기록 표, 버전 또는 이름)로 판단, 기록 없는 파일은 `assume_applied_through` 이하만 적용됨으로 본다. 순서 어긋남·기록 없는데 표가 있으면 멈춤. 실제 적용 전 `backup.yml`을 먼저 부르고, 파일마다 한 트랜잭션(적용+기록 1행), 첫 실패에서 멈춤. 스크립트 `scripts/migrate.sh`, CI `db` 작업이 로컬 Postgres로 두 번 실행해 멱등 확인(`scripts/migrate-test.sh`). main push 자동 적용은 운영 DB 변경이 KO 확인 대상이라 하지 않는다(9-1절 옵션 B에서 다시 검토) |
| `load-passed.yml` | 수동 (Environment `production` 승인 1번) | 교차 검수(`content/crosscheck/`) 판정이 `통과`인 시나리오만 일괄 ⑥ 적재하고 게시(T7.3, `pipeline/load_passed.py`). 입력 `events`(비우면 전부)·`dry_run`(기본 켬)·`publish`(기본 켬, 끄면 적재만). 미리보기 작업이 목록을 보여 준 뒤 승인을 기다린다. 검수 뒤 바뀐 파일·규칙 문제가 있는 사건은 빼고, DB 최신 버전과 같은 파일이면 건너뛴다. 구조화는 바꾸지 않는다. 게시는 관리 화면과 같은 `review_scenario` 함수로 하고(기록 `reviews`, 게시자 = 하나뿐인 관리자 또는 Secrets `PUBLISHER_ID`), 검수한 AI가 작성한 AI와 같은 회사이거나 적재 뒤 사람이 고침·반려·내림 한 시나리오는 게시하지 않는다 |
| `review-signals.yml` | 주 1회 (P2) | 학습자 신호 → 재검토 대기열 |

- OPIS 접근: `--http1.1`, 요청 간 1~2초 간격, 재시도 3~4회 (서버 응답 느림 확인)
- 실패해도 재실행 가능하도록 단계별 멱등성(sha256, opis_event_seqn 기준)
- 생성물에는 반드시 `source_page` 인용 포함, 인용 없는 항목은 검수 화면에서 경고

## 7. RAG 설계

- 검색: **하이브리드** = pgvector 코사인 유사도 + pg_trgm/키워드 점수, 사건 범위 필터(현재 보고 있는 사건 우선)
  - 구현: DB 함수 `search_chunks(p_query, p_embedding, p_event_id, p_limit)` (마이그레이션 014). 점수 = 0.7×벡터 + 0.3×`word_similarity`(임베딩 없는 청크·질문은 키워드만), 같은 사건 +0.1, 최대 20개. security invoker라 RLS(`chunks_read`)를 그대로 탄다. 가중치는 초기값이며 T2.7 질의로 조정한다
  - "사건 범위 필터(현재 보고 있는 사건 우선)"의 해석: **우선(가산점)이지 차단이 아니다.** 보고 있는 사건의 청크를 앞에 두되 다른 사건의 청크도 근거가 될 수 있다(비슷한 사건을 묻는 질문, 사건 없이 묻는 질문). 그래서 근거·인용·출처마다 **어느 사건의 보고서인지**를 함께 싣는다(F-RAG-02 출처 추적). 마이그레이션 017이 `search_chunks`가 돌려주는 열에 `event_folder`(`events.source_folder` = 앱 사건 id)·`event_date`·`event_unit`·`event_title`을 더했다(점수·인자·권한·RLS는 014와 같음). 사건 정보가 없는 행(017 전 함수)은 앱이 근거로 쓰지 않는다 → **017은 014·015 뒤, 이 코드 배포 전에 적용**
- 임베딩 모델 (한국어 필수, OpenRouter 무료 범위 검토 결과)
  - **채택: `nvidia/nemotron-3.5-embed-1b:free`**
    - OpenRouter 임베딩 모델 중 무료는 Nemotron 3.5 Embed 1B/8B 두 개뿐 (2026-12 확인)
    - 한국어 포함 34개 언어 텍스트 검색 지원, 문맥 32K 토큰, 이미지 검색도 지원(그림 검색 확장 가능)
    - 기본 2048차원 → **1024차원으로 잘라 L2 정규화 후 저장** (pgvector HNSW 인덱스 한도 2,000차원 이내, 저장공간 절약)
    - 8B는 4096차원·더 무거움 → 35~460건 규모에는 1B로 충분
  - 주의: 무료 엔드포인트는 NVIDIA가 로그를 보관 → 공개 OPIS 문서는 문제없으나, 사용자 질문에 개인정보 입력 금지 안내
  - 대체(fallback): `baai/bge-m3` (다국어, 1024차원, 100만 토큰당 $0.01 → 35건 전체 임베딩 수 센트 수준, 충전 크레딧에서 차감)
    - **같은 벡터 공간이 아니므로** 대체 모델로 바꾸면 전체 재임베딩 필요 → `chunks.embedding_model` 컬럼으로 모델 기록
  - 구현 초기에 한국어 질의 20개로 검색 품질(상위 5개 적중률) 비교 테스트 후 확정
    - 측정(2026-12-14, 월성2 청크 80개, `embed-eval` 워크플로 run 49216065329): Nemotron 3.5 Embed 1B **19/20(95%)**, 임베딩 없는 글자 겹침 기준선 14/20(70%). 놓친 1건은 수치(7,436 mm)를 묻는 질의 → 키워드 검색과 섞는 하이브리드가 필요한 이유와 맞는다
    - 비교(run 49216739671, 같은 질의·청크): **Nemotron 19/20(95%) > bge-m3 17/20(85%)** > 기준선 14/20(70%) → **Nemotron 3.5 Embed 1B 확정**, bge-m3는 대체로 유지. 사건 1건·질의 20개 기준이라 MVP 사건을 늘릴 때 다시 잰다
  - 임베딩 장애 시: 키워드·트라이그램 검색만으로 동작
- 생성: 상위 5~8개 청크를 근거로 답변, 프롬프트에 "근거 밖 내용 금지, 각 문장에 [문서, 쪽] 인용, 근거 없으면 '보고서에서 확인되지 않음'"
- 후처리: 인용 쪽 번호가 검색된 청크에 실제 있는지 검증, 없으면 답변 폐기 후 재시도 1회
  - 구현(`src/domain/rag.ts`, `src/features/rag/answer.ts`): 모델은 검색된 청크의 순번 `[n]`으로 인용하고, 화면에는 그 청크의 사건·문서·쪽으로 바꿔 보여 준다. 프롬프트의 근거마다 사건을 적고(`[1] (2025.09.19 · 월성2호기 · 조사보고서 7쪽, 절)`), 근거가 여러 사건에서 왔으면 문장에 어느 사건인지 밝히게 한다. 검색되지 않은 번호나 인용 없는 문장이 하나라도 있으면 실패 → 문제를 알려 1회 재시도 → 다시 실패하면 폐기. 근거가 0건이면 모델을 부르지 않고 "보고서에서 확인되지 않음"
- 라우트(T4.1): `POST /api/rag` `{question, eventId?}` → `{sentences, notFound, sources[사건·문서·쪽], keywordOnly, model, cached, remaining}`(T4.4: `cached`·`remaining`). 로그인 필수(401), 입력 오류 400, 일일 한도 초과 429(T4.4), 키·모델 미설정·제공자 장애·인용 검증 실패는 503 + 안내 문구(스택·키 비노출, F-RAG-04)
  - `eventId`: 화면이 아는 **앱 사건 id(폴더명, `/events/[id]`의 id, 예 `2025-09-19_월성2호기`)** 를 그대로 보낸다. 서버가 사용자 권한(RLS `events_read`)으로 사건 DB id로 바꿔 검색·캐시 키에 쓴다. 사건 DB id(uuid)도 받는다. 없거나 볼 수 없는 사건이면 사건 우선 없이 답한다(오류 아님). 글이 아니거나 100자를 넘으면 400
  - 출처 모양: `sources[]` = `{eventId(사건 DB id), eventFolder(앱 사건 id), eventLabel("2025.09.19 · 월성2호기"), documentKind("investigation"|"grade"), page, label("2025.09.19 · 월성2호기 · 조사보고서 7쪽")}` — 같은 사건·문서·쪽은 한 번만. `sentences[].citations[]` = `{n, eventId, eventFolder, eventLabel, documentKind, page}`
  - 화면(T4.5): 출처 칩은 **칩의 `eventFolder`** 로 사건을 찾아 그 사건의 원문 쪽을 연다(보고 있는 사건으로 열지 않는다). `eventFolder`가 보고 있는 사건과 다르면 칩에 `eventLabel`을 함께 보인다
  - 환경변수(서버 전용, DB AI 프로필 라우팅 전까지 — T6.4는 관리 목록·키·연결 테스트까지, 라우팅은 후속): `OPENROUTER_API_KEY`(파이프라인과 같은 키), `RAG_MODEL`(답변 모델 ID). 임베딩 모델은 위 채택 모델로 고정(저장된 벡터와 같은 공간)
- 한도: 사용자당 하루 20회, 동일 질문은 `rag_cache` 재사용, 실패 시 대체 프로필 → 그래도 실패하면 "잠시 후 다시" 안내(학습 흐름 유지)
  - 구현(T4.4, 마이그레이션 015, `src/features/rag/ragRequest.ts`): 순서 = 캐시 → 한도 → 검색·답변 → 캐시 저장
    - 캐시: 같은 질문(공백·대소문자 무시)·같은 사건(`eventId`, 없으면 없음끼리)의 저장된 답을 한도를 쓰지 않고 돌려준다(`cached: true`, `model: null`). 근거를 못 찾은 답·키워드만으로 찾은 답은 저장하지 않는다(청크 적재·임베딩 후 더 나은 답이 나올 수 있음). 저장된 인용도 사건(`eventId`·`eventFolder`·`eventLabel`)을 갖는다. 사건 없는 예전 답은 읽을 때 캐시 없음으로 보고, 017이 캐시를 한 번 비우며 `rag_cache_put`이 그런 행을 새 답으로 바꾼다. 캐시 함수는 service_role 전용이라 서버 전용 키 `SUPABASE_SERVICE_ROLE_KEY`가 있을 때만 쓰고, 없으면 캐시 없이 답한다(학습자 세션으로 열면 남이 볼 답을 지어 넣을 수 있음)
    - 한도: 모델을 부르기 전에 `rag_use()`가 늘리고 확인을 한 문장으로 해 동시에 불러도 20회를 넘지 않는다. 날짜는 서울 기준. 다 쓰면 429 `daily_limit` + "오늘 … 모두 쓰셨어요. 내일 다시 물어봐 주세요" (모델 호출 없음). 답변이 실패해도 되돌리지 않는다(되돌리는 함수를 열면 한도를 비울 수 있음). 응답의 `remaining`으로 "오늘 17회 남음"을 보인다
    - 대체 프로필: 선택 환경변수 `RAG_FALLBACK_MODEL`(서버 전용, 같은 OpenRouter 키). 답변 모델이 장애·인용 검증 실패로 끝나면 같은 근거로 대체 모델에게 한 번 더 묻는다(검색은 다시 하지 않음). DB AI 프로필 라우팅은 T6.4 후속(아래 8절)

## 8. AI 프로필 기능

- 등록 필드: 이름, 유형(external/internal), Base URL, 모델, API 키, 용도, 우선순위, 일일 한도
- 연결 테스트: 서버 라우트에서 짧은 요청 전송 → 지연·성공 여부 표시
  - 구현(T6.4): `POST /api/ai/test` `{profileId}` → 관리자 세션 확인(아니면 403) → 관리자 세션으로 프로필 행 읽기 → 키가 있으면 서버 전용 키 `SUPABASE_SERVICE_ROLE_KEY`로 `ai_profile_key` 호출(없으면 `no_server_key` 안내) → OpenAI 호환 요청 1회(대화 모델 `/chat/completions` max_tokens 1, 임베딩만인 프로필은 `/embeddings`, 제한 15초, 키 없는 사내망은 Authorization 없이) → `{ok:true, latencyMs, model}` 또는 `{ok:false, code(rate_limit·timeout·unavailable·bad_output·no_server_key·not_found·denied), message}`. 키·응답 본문은 응답·오류·기록에 넣지 않는다(`src/adapters/llm/connectionTest.ts`). `Cache-Control: no-store`, 로컬 모드 404. 사내망 주소는 Vercel에서 닿지 않아 `unavailable`로 나온다(9절)
  - 화면 `/admin/ai-profiles`(관리자만): 카드 목록(켜진 것→우선순위→이름), 추가·고치기(이름·유형·Base URL(http(s), 아이디·비밀번호·쿼리 없이)·모델·API 키·용도·우선순위(기본 100, 작을수록 먼저)·일일 한도(선택)·사용), 켜기·끄기. 삭제 화면은 없다(끄기로 대신)
- 라우팅: 용도별로 활성 프로필을 우선순위 순서로 시도, 실패·한도 초과 시 다음 프로필
  - (후속) 이 규칙은 아직 DB 프로필로 동작하지 않는다. RAG는 환경변수(`RAG_MODEL`·`RAG_FALLBACK_MODEL`·`OPENROUTER_API_KEY`), 파이프라인은 `pipeline/profiles.json`+GitHub Secrets가 그대로 원천이고, DB 프로필은 관리용 등록부다. 연결 시 RAG 임베딩 모델은 저장 벡터와 같은 모델이어야 한다(7절)
- 호출 로그: 성공률, 지연, 토큰, 오류 (관리자 대시보드)
- 프롬프트는 저장소 `prompts/*.md`로 버전 관리

## 9. 배포 환경

| 환경 | 구성 | AI |
|---|---|---|
| 인터넷(우선) | Vercel + Supabase Cloud | 외부 프로필(OpenRouter 등) |
| 사내망(향후) | 같은 Next.js 앱을 Docker로 사내 서버 배포 + Supabase 셀프호스팅 | internal 프로필(사내 LLM 서버) |

- 코드는 동일, 환경변수(`SUPABASE_URL`, 키 등)만 교체. 플랫폼 종속 기능(Vercel 전용 API) 사용 최소화
- 브랜치 전략: `main`(운영), PR마다 프리뷰 배포

### 9-1. 배포 방식 (기본안 / 옵션)

| 구분 | A. Vercel Git 연동 (**기본**) | B. GitHub Actions → Vercel CLI (**옵션**) |
|---|---|---|
| 동작 | push·PR 시 Vercel이 직접 빌드·배포 | Actions에서 lint·테스트·계약 테스트 통과 후 `vercel build` → `vercel deploy --prebuilt` |
| 장점 | 설정 거의 없음, PR 코멘트·프리뷰 자동 | **테스트 실패 시 배포 차단**, DB 마이그레이션→배포 순서 제어, 배포 조건(경로·라벨·수동 승인) 자유 |
| 단점 | 테스트 실패해도 배포됨(CI는 별도 확인), 마이그레이션 순서 제어 어려움 | 워크플로 관리 필요, Actions 분 소모, 프리뷰 URL PR 코멘트는 직접 구현 |
| 무료 한도 | Vercel Hobby 일 100회 배포, 빌드 2 vCPU | 동일 + GitHub Actions: 비공개 저장소 월 2,000분(공개 무제한). 1회 약 4~6분 → 월 300회 이상 여유 (파이프라인 배치와 분 공유 주의) |
| 추천 시점 | MVP 초기 | 마이그레이션·테스트가 늘어나는 M3 이후 또는 파일럿 운영 시 |

**옵션 B 구성**
- `vercel.json`: `{"git": {"deploymentEnabled": false}}` (이중 배포 방지)
- GitHub Secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF`(운영), `SUPABASE_PROJECT_REF_STAGING`(선택)
- 앱 런타임 환경변수(Supabase URL·키 등)는 Vercel 프로젝트 설정에 두고 `vercel pull`로 내려받음 (저장소·Actions 로그에 노출 금지)

**워크플로**
```
deploy-preview.yml  (pull_request)
  lint → typecheck → unit/계약 테스트 → (선택) staging DB에 migration
  → vercel pull --environment=preview → vercel build → vercel deploy --prebuilt
  → PR에 프리뷰 URL 코멘트

deploy-prod.yml  (push to main, 선택: environment 수동 승인)
  lint → test → supabase db push (운영 마이그레이션)
  → vercel pull --environment=production → vercel build --prod → vercel deploy --prebuilt --prod
  → 스모크 테스트(헬스체크·로그인 페이지) → 실패 시 이전 배포로 `vercel rollback`
```

**DB 마이그레이션 순서 원칙**
1. 마이그레이션은 `supabase/migrations/*.sql`로 버전 관리, 앱 배포 **전에** 적용
2. **확장 → 배포 → 정리**(expand/contract): 컬럼 추가·새 테이블은 먼저, 기존 컬럼 삭제·이름 변경은 새 버전 배포 후 다음 릴리스에서
3. 마이그레이션 실패 시 배포 중단 (앱은 이전 버전 유지)
4. Supabase 무료 프로젝트 2개 한도 → 운영 1 + 스테이징 1 사용 가능 (스테이징도 7일 미사용 시 일시정지, keepalive 대상에 포함)
5. 옵션 A 사용 시에도 마이그레이션은 Actions(`migrate.yml`, main push)에서 먼저 실행하고, Vercel 배포는 "Ignored Build Step"으로 마이그레이션 성공 후에만 진행하도록 구성 가능

## 10. 화면·라우트 (요약, 상세는 05_UXUI 3·5절)

| 경로 | 화면 |
|---|---|
| `/login` | 매직링크 로그인 |
| `/onboarding` | 직무 모드 선택. 첫 실행(`domain/guide.ts` `firstRunStep`이 `done`이 아님)이면 다음은 `/onboarding/trial`, 설정에서 다시 고른 것이면 홈 |
| `/onboarding/trial` | 첫 실행 3분 체험 시나리오 안내(09 G1, T9.3). 후보는 저장소 예시 + 게시 시나리오(`learnerContent`, 세션을 읽으므로 Suspense 안), 고르기는 `pickTrialScenario`. [체험 시작]·[나중에 하기]가 진도 스냅샷 `guide.firstRunDone = true`를 저장한다(새 표 없음, `learner_progress` jsonb·로컬은 localStorage) |
| `/` | 홈: 오늘의 사건, 이어하기, 연속일·시즌(P2) |
| `/events`, `/events/[id]` | 사건 라이브러리·상세(요약, 타임라인, 원인, 그림, 원문) |
| `/events/[id]/report/[doc]?page=N` | 앱 안 원문 보고서 보기. `doc`은 `investigation`(사건조사보고서)·`grade`(등급평가), 그 사건에 없는 종류·없는 사건은 404. 사건 상세 원문 탭·AI 조사관 출처 칩·ⓘ 근거 쪽이 모두 여기로 연다(`reportViewerHref`). pdf.js(`pdfjs-dist` legacy 빌드, 이 화면에서만 동적 import)로 모든 쪽을 화면 너비 캔버스로 위→아래 이어 그리고, 화면 가까운 쪽만 그린다(멀어지면 비움, 화면 배율 최대 2배). `page`로 바로 이동, "N / 총 M쪽", 2배 보기 토글, 브라우저 확대 허용. 작업자·wasm 디코더는 `scripts/copy-pdfjs.mjs`가 빌드 전에 `public/pdfjs/`로 복사(커밋 안 함). **원본 주소는 `reportSourceUrl()` 한 곳**: 지금은 공개 저장소 `raw.githubusercontent.com/.../main/data/reports/<연도>/<폴더>/<파일>`(CORS `*`), 5절 권한표의 계획(documents Storage, 게시된 사건만 서명 URL)으로 옮기면 이 함수만 바꾼다. 텍스트 선택 층은 없다 |
| `/sim/[scenarioId]` | 시뮬레이션 진행 |
| `/collection` | 도감: 사건 카드, 배지, 원인유형 진척 |
| `/me` | 나: 오답·함정 노트, 판단 리포트(P2) |
| `/me/settings` | 설정: 직무 모드, 글자 크기, 다크 모드, 알림, 정보 |
| `/me/settings/guide` | 사용법(09 G4, T9.6 일부): 학습 순서·처음 안내 다시 보기(`guide.firstRunDone = false`)·자주 묻는 것 |
| `/admin/events` | 사건 관리: 목록(상태·등급 필터)·안전문화 결여 상향 여부·원인유형 태그(원인·교훈) 보정·상태 변경(확인 단계), 관리자만 (T6.2). 안전문화 보정은 학습자 사건 화면에 바로 반영(5절) |
| `/admin/review` | 검수 |
| `/admin/ai-profiles` | AI 프로필: 카드 목록·추가·고치기·켜기/끄기·연결 테스트, 관리자만 (T6.4, 8절) |
| `/admin/users` | 가입한 사용자 목록(이메일 표시)·역할 변경 (T6.6) |
| `/admin/stats` | 학습 통계 |
| `/admin/invites` | 사용자 초대·허용 메일 도메인 (T6.6 기본) |
| `/api/rag`, `/api/ai/test`, `/api/provenance/[type]/[id]` | 서버 라우트. `/api/ai/test`는 AI 프로필 연결 테스트(T6.4, 관리자만, 8절) |
| `/api/reports/[folder]/[doc]` | 검수 화면 원문 PDF(T6.3). 얇은 스트리밍 프록시: `folder`는 저장소 사건 폴더(`YYYY-MM-DD_호기`, `src/generated/events.json`에 있는 것만), `doc`은 `investigation`·`grade`. 원본 주소는 사건 목록의 파일 이름으로만 만들어(요청 글자로 경로를 만들지 않음) `raw.githubusercontent.com/.../main/data/reports/<연도>/<폴더>/<파일>`(기준 주소는 `domain/reportViewer.ts` `REPORTS_RAW_BASE` 한 곳)을 서버에서 받아 본문을 그대로 흘려보낸다: `application/pdf`·`inline`·`Cache-Control: private, max-age=3600`. GitHub 주소를 직접 iframe에 넣을 수 없어서(`X-Frame-Options: deny`) 같은 출처로 내준다. 배포 함수에 PDF를 싣지 않는다. Supabase 모드는 스태프만, 로컬 모드는 누구나(공개 저장소 파일). 목록 밖·권한 없음·원본 404는 본문 없는 404, 원본 오류는 502. 나중에 PDF를 Supabase Storage(비공개 버킷)+서명 URL로 옮기면 `REPORTS_RAW_BASE`·`reportRawUrl`만 바꾼다 |
| `/api/mascot/[name]` | 웅찌 이미지(T10.3). `name`은 정해진 40개(`po_01`~`po_20`·`fe_01`~`fe_10`·`ds_01`~`ds_10`)만. 로그인 사용자 세션으로 비공개 버킷 `mascot`에서 `<name>.webp`를 읽어 `image/webp`·`Cache-Control: private, max-age=86400`로 내준다. 목록 밖·비로그인·로컬 모드·파일 없음은 본문 없는 404 (서비스 롤 키 안 씀) |
| `/icon.svg`, `/favicon.ico`, `/apple-icon.png`, `/icons/*.png` | 앱 아이콘(12_브랜딩 4절). `app/icon.svg`(라이트·다크) 원본에서 `npm run gen:icons`로 PNG·ICO 생성. 로고는 시안 A 잠정 |
| `/manifest.webmanifest` | `app/manifest.ts`: 이름·아이콘·색(홈 화면 설치) |
| `/sw.js` | 서비스 워커(T3.12, `public/sw.js`). 응답 헤더 `Cache-Control: no-cache, no-store, must-revalidate`·`Content-Security-Policy: default-src 'self'; script-src 'self'`(`next.config.ts`). 등록은 `features/pwa/ServiceWorkerRegistrar`가 **운영 빌드에서만**(`scope` `/`, `updateViaCache: 'none'`). 규칙은 11절 오프라인 |
| `/opengraph-image`, `/twitter-image`, `/events/[id]/opengraph-image`, `/events/[id]/twitter-image` | 공유 미리보기 그림 1200×630(next/og, Pretendard, 빌드 때 생성). 사건별은 OPIS 공개 사실(제목·날짜·호기·INES 등급·안전문화 결여 상향)만. 로그인 화면은 기본 그림. `metadataBase`는 `NEXT_PUBLIC_SITE_URL` → Vercel 운영 주소 → Vercel 배포 주소 → localhost (12_브랜딩 5절) |

## 11. 비기능 요구사항

- 성능: 모바일 LCP 3초 이내, 시뮬레이션 장면 전환 300ms 이내(다음 장면 미리 로드)
- 오프라인: 최근 학습한 사건 3개와 진행 중 시나리오 캐시 (T3.12, `public/sw.js`)
  - 저장: 사건 화면 `/events/<id>` 최근 3개, 시뮬레이션 화면 `/sim/<id>` 최근 3개의 HTML(쿼리 없는 주소만, 같은 출처 200 HTML만). "진행 중 시나리오"는 따로 표시가 없어 **최근 연 시뮬레이션 3개**로 본다. 그 화면이 쓰는 `/_next/static` 파일·아이콘은 정적 저장소(최대 120개)에 둔다. 120개를 넘으면 저장한 화면이 쓰지 않는 파일부터 오래된 순으로 지운다. `/_next/static`(해시 이름)은 저장본 그대로, 아이콘은 저장본을 먼저 주고 뒤에서 새로 받는다(stale-while-revalidate)
  - 화면 요청은 **네트워크 먼저**, 실패할 때만 저장본. 저장본도 없으면 오프라인 안내(배너 문구 + 저장된 사건·시뮬레이션 링크, 503). 클라이언트 화면 이동(RSC)은 워커가 보지 못하므로 화면이 경로를 알려 주면(`postMessage({type:"visit"})`) 워커가 사건·시뮬레이션 주소만 골라 HTML을 받아 둔다(1분 안에 저장했으면 생략). 메시지는 이 워커의 같은 출처 창에서 온 것만 받고, 경로는 같은 출처로 풀리는 것만 쓴다(`//evil`·`/\evil` 거름)
  - **보관 기한**: 저장한 지 7일이 지난 저장본은 쓰지 않고 지운다(저장 시각 헤더 `x-naramyeon-cached-at`, 모르거나 미래 시각이면 버림). 온라인에서 받은 화면이 404·410이면(게시 내림·삭제) 그 저장본을 바로 지운다. 서버 오류(5xx)는 저장본을 그대로 둔다
  - 손대지 않는 요청: GET 아님, 다른 출처(Supabase Storage·서명 URL·GitHub), `/api/*`(`/api/rag` 포함), `/admin*`, `/auth/*`, RSC·프리페치·서버 액션 요청, 쿼리에 토큰·서명이 붙은 주소, `/_next/image`, 보고서 보기 `/events/<id>/report/*`
  - 저장하는 HTML에서 `token` 값은 어느 꼴이든(`?token=`·`&token=`·`&amp;token=`·`\u0026token=`·`%3Ftoken%3D` 등, sign·render/image 주소 모두) `redacted`로 지운다(그림 파일은 다른 출처라 저장하지 않음)
  - **세션이 끊기면 지움**: 사건·시뮬레이션 화면은 서버가 세션 표시 `<span hidden data-naramyeon-session="1|0|local">`(`features/pwa/SessionMarker`)를 그린다. 워커는 받은 화면의 표시가 `1`(로그인)·`local`(로컬 모드, 사용자별 내용 없음)일 때만 저장하고, `0`(비로그인 — 세션 만료 포함)이거나 표시가 없으면 저장한 화면을 모두 지우고 저장하지 않는다. 앱은 세션이 끝나도 `/login`으로 돌려보내지 않으므로(학습 화면은 비로그인도 열림) 이 표시로 판단한다. 그 밖에 로그아웃(`POST /auth/signout`)·`/login` 화면 이동·`/auth/callback` 문서 요청(메일 링크로 계정을 바꿀 때)도 저장한 화면을 모두 지운다(요청은 그대로 서버로)
  - 지우기와 저장이 겹치면: 지울 때마다 세대 번호를 올리고, 받기 시작한 뒤 세대가 바뀐 응답은 저장하지 않는다(로그아웃 직전에 받던 화면이 다시 들어오지 않게)
  - 판단 함수는 워커 파일 안의 순수 함수이고 `features/pwa/sw.test.ts`가 파일을 그대로 읽어 시험한다. E2E는 `serviceWorkers: "block"`(워커 요청은 `page.route`를 거치지 않음)이라 배너·헤더만 본다
  - 로그아웃은 기기 `localStorage`의 체험 진도(`opis-edu:progress:v1`)는 지우지 않는다(이 작업 범위 밖, 로그인 사용자 진도는 서버에 있음)
  - 저장 규칙을 바꾸면 `SW_VERSION`을 올린다(이전 판 저장본은 활성화 때 지움)
  - **되돌리기**(워커가 문제를 일으킬 때). `/sw.js` 404는 이미 깔린 워커를 지우지 않으므로 PR만 되돌리면 안 된다.
    1. **먼저** `public/sw.js`를 아래 자기 해제 워커로 바꿔 배포한다. 브라우저는 화면을 열 때마다 `/sw.js`를 새로 확인하므로(`no-store`·`updateViaCache: 'none'`) 다음 방문에 이 워커가 깔리고, 저장본을 지우고 스스로 해제한 뒤 열린 창을 새로 고친다. 등록 코드가 남아 있어도 이 파일이 다시 깔릴 뿐 아무것도 저장하지 않는다
       ```js
       self.addEventListener("install", () => self.skipWaiting());
       self.addEventListener("activate", (event) => {
         event.waitUntil((async () => {
           const names = await caches.keys();
           await Promise.all(names.filter((n) => n.startsWith("naramyeon-")).map((n) => caches.delete(n)));
           await self.registration.unregister();
           const wins = await self.clients.matchAll({ type: "window" });
           wins.forEach((c) => c.navigate(c.url));
         })());
       });
       ```
    2. 보조: Vercel 환경변수 `NEXT_PUBLIC_SW_DISABLED=1`로 다시 배포하면 등록 코드(`ServiceWorkerRegistrar`)가 이 출처의 워커를 모두 해제하고 `naramyeon-*` 저장본을 지운다(온라인으로 화면을 한 번 열면). 1이 어려울 때나 1과 함께 쓴다
    3. 대부분 사용자가 한 번씩 연 뒤(며칠) 서비스 워커 코드를 되돌린다
- 접근성: WCAG 2.1 AA 목표, 글자 크기 조절
- 로깅: 학습 이벤트(시작·선택·완료) 테이블 기록, 개인 식별 최소화
- 백업: 무료 플랜은 자동 백업 제한 → GitHub Actions로 주 1회 `pg_dump`(public 스키마 구조+데이터, auth·storage 제외). 공개 저장소 아티팩트는 로그인한 누구나 내려받을 수 있어 `BACKUP_PASSPHRASE`로 gpg 대칭 암호화한 파일만 30일 보관

## 12. 테스트

- 단위: 점수·XP·연속일 규칙, AI 라우팅·대체
- 통합: RLS 정책(역할별 접근), RAG 인용 검증
- E2E: Playwright 모바일 뷰포트로 로그인 → 시뮬레이션 완료 흐름
- 콘텐츠 품질: 생성 JSON 스키마 검증, 인용 누락 검사

## 13. 결정 필요 / 리스크

| 항목 | 내용 |
|---|---|
| 임베딩 모델 | Nemotron 3.5 Embed 1B(무료) 채택, 한국어 품질 테스트로 최종 확인. 무료 모델 중단 시 bge-m3로 재임베딩 |
| Vercel Hobby 정책 | 기관 업무 사용 해석 → 파일럿 후 Pro 전환 여부 결정 |
| OPIS 이용 조건 | robots.txt 없음(404). 공개 자료지만 출처 표기, 재배포 범위는 KINS 정책 확인 권장 |
| Supabase 일시정지 | keepalive 크론으로 대응, 실패 시 대시보드에서 수동 재개 |
| 게시 내린 사건의 라이브러리 노출 (T6.2) | 학습자 사건 목록은 저장소(index.csv) 기준이라, 관리자가 사건 게시를 내려도 라이브러리·도감에서 사건 자체는 남는다(시나리오·분석·그림·AI 근거만 사라짐, `/admin/events` 안내 문구와 같음). DB 게시 사건만 보이게 바꾸면 아직 적재·게시되지 않은 사건이 학습자에게서 사라지므로, 전체 사건 게시 후 기준을 DB로 옮길지 결정 필요(KO) |

## 14. 설계 원칙: SOLID 적용 (Next.js/TS 함수형 스타일)

클래스 상속 대신 **TypeScript 타입(인터페이스) + 순수 함수 + 레지스트리(Map)** 로 적용한다. Python 배치도 같은 구조(Protocol + 등록 함수).

### 14.1 모듈 구조
```
src/
  domain/            # 순수 타입·규칙 (외부 의존 없음)
    event.ts  scenario.ts  gamification/xp.ts  gamification/streak.ts
    plant.ts           # 발전소 기준표(본부→발전소→호기, 노형·루프·설비용량·운영허가일·상태) + 호기 이름 해석(cardArt도 사용) (T3.15)
    unitInfo.ts        # 사건 상세 "이 호기 정보" 줄·시뮬레이션 시작 안내 문구 (plant.ts 값만, T3.19)
  ports/             # 인터페이스 (DIP의 "추상")
    llm.ts(TextGenerator·Embedder)  contentRepo.ts  progressRepo.ts  …   # EventSource·Evaluator는 파이프라인(Python)에 둔다
  adapters/          # 구현 (교체 가능)
    llm/openaiCompatible.ts        # OpenRouter·사내망 공통
    embedder/openaiCompatible.ts
    repo/supabase*.ts
  content-types/     # 학습 형식 플러그인 (OCP)
    simulation/  microcard/  tutor/   (각각 index.ts에서 register)
  features/          # 화면 단위 (app/ 라우트가 사용)
  app/               # Next.js 라우트 (얇게: 입력 검증 → 유스케이스 호출 → 응답)
pipeline/            # Python: collect/ parse/ chunk/ structure/ author/ qa/ upload/ (단계별 패키지)
```

### 14.2 원칙별 적용
| 원칙 | 적용 위치 | 구체 설계 |
|---|---|---|
| **SRP** 단일 책임 | 파이프라인 단계, 라우트, 게이미피케이션 규칙 | 단계 하나 = 패키지 하나(collect·parse·…·qa), 입력·출력은 파일/DB 레코드로만 연결. API 라우트는 검증·호출·응답만. XP·연속일·배지 규칙을 각각 별도 순수 함수로 |
| **OCP** 개방·폐쇄 | 학습 형식, 사건 소스, 평가 루브릭, 배지 | `ContentType` 레지스트리: 시뮬레이션 → 마이크로카드 → 튜터를 **새 폴더 추가 + register**로 확장, 기존 코드 수정 없음. 루브릭·배지 규칙은 데이터(JSON/DB)로 정의해 코드 변경 없이 추가 |
| **LSP** 치환 | AI 어댑터, 사건 소스 어댑터 | 모든 `LlmProvider` 구현은 같은 계약(입력·출력·오류 타입)을 지킨다: 실패 시 throw 대신 `Result{ok:false, code:'rate_limit'|'timeout'|'bad_output'}` 반환. 라우터가 구현 종류와 무관하게 대체(fallback) 가능. **계약 테스트**를 모든 어댑터에 동일 적용 |
| **ISP** 인터페이스 분리 | AI 용도, 저장소, 역할 | 거대한 `AiService` 대신 `TextGenerator`, `Evaluator`, `Embedder`, `VisionDescriber` 분리 (임베딩만 되는 모델이 generate를 구현할 필요 없음). 저장소도 `ContentReader`(학습자) / `ContentWriter`(파이프라인) / `ReviewRepo`(검수자) / `ProgressRepo`로 분리. 역할별 화면은 필요한 포트만 주입 |
| **DIP** 의존성 역전 | 유스케이스 ↔ 외부 서비스 | `runRag(deps:{retriever, generator, cache})`, `runQaLoop(deps:{generator, evaluator, rules})`처럼 **함수 인자로 포트 주입**. OpenRouter·사내망·Supabase는 adapters에만 존재. 조립은 `composition.ts` 한 곳에서 AI 프로필 설정을 읽어 수행 |

### 14.3 핵심 포트 (예시)
```ts
// ports/llm.ts
type Result<T> = { ok: true; value: T } | { ok: false; code: 'rate_limit'|'timeout'|'bad_output'|'unavailable'; message: string };
interface TextGenerator { generate(req: { system: string; prompt: string; jsonSchema?: object }): Promise<Result<{ text: string; model: string }>> }
interface Evaluator     { evaluate(req: { draft: unknown; rubric: Rubric; sources: Chunk[] }): Promise<Result<QaScores>> }
interface Embedder      { embed(texts: string[]): Promise<Result<{ vectors: number[][]; model: string; dim: number }>> }

// pipeline/collect.py EventSource(Protocol)  (OPIS 외 소스 확장: 해외 OE, 사내 보고서 등. 수집은 파이프라인만 하므로 앱 쪽 포트는 두지 않는다)
interface EventSource { id: string; listNew(since: Date): Promise<EventRef[]>; fetchDocuments(ref: EventRef): Promise<RawDoc[]> }

// content-types/registry.ts
interface ContentType<T> { kind: 'simulation'|'microcard'|'tutor'|string; generate: (e: StructuredEvent, deps) => Promise<T>; rubric: Rubric; Player: React.FC<{ item: T }> }
```
- AI 프로필(DB)의 `provider_type`·`purpose` → `composition.ts`가 해당 어댑터 생성 → 유스케이스는 어떤 벤더인지 모름

### 14.4 테스트 연계
- 포트별 **가짜 구현(fake)** 으로 유스케이스 단위 테스트 (네트워크·무료 한도 소모 없음)
- 어댑터 계약 테스트: 같은 테스트 묶음을 OpenRouter·사내망 어댑터에 실행
- 새 ContentType 추가 시 기존 테스트 무변경 통과가 OCP 준수 기준
- 계층 규칙 자동 검사 (T8.5): `eslint.config.mjs`의 `no-restricted-imports`(domain·ports·content-types·adapters·features가 금지된 계층을 import하면 lint 실패), `src/architecture.test.ts`(`"use client"` 파일이 서버 전용 모듈을 거쳐 import하는지, 서버 전용 키(서비스 롤·AI 키·DB 주소·토큰)를 `app/api`·`adapters` 밖에서 읽는지)

### 14.5 과설계 방지 (실용 기준)
- 구현이 1개뿐이고 교체 계획이 없으면 포트를 만들지 않는다 (예: Storage는 Supabase 직접 사용)
- 포트는 **2번째 구현이 실제로 필요하거나 테스트 대역이 필요할 때** 도입: LLM·임베딩(외부/사내망), 사건 소스(확장 예정), 콘텐츠 유형(로드맵 확정)
- DI 컨테이너·추상 클래스 계층 도입 금지, 함수 인자 주입으로 충분
- 파일 하나에 인터페이스 하나 강제 금지, 관련 타입은 모아 둔다

## 15. 가정과 한계 (기술)
**가정**
- OPIS 사이트 구조(목록·상세·다운로드 엔드포인트)가 크게 바뀌지 않는다
- Supabase·Vercel·OpenRouter 무료 정책이 파일럿 기간 유지된다
- 35건 규모에서 DB 500MB·파일 1GB 안에 들어간다 (현재 PDF 약 87MB)

**한계**
- Vercel(인터넷)에서는 사내망 AI 엔드포인트에 접근할 수 없다. 사내망 프로필은 사내 배포 시에만 동작
- 무료 모델은 예고 없이 중단·변경될 수 있다. 임베딩 모델 교체 시 전체 재임베딩 필요
- 무료 플랜은 자동 백업·SLA가 없다 (주 1회 pg_dump로 보완)
- PDF 내 이미지 일부는 품질이 낮거나 분할돼 있어 자동 추출 후 수작업 보정이 필요할 수 있다
- 기술 안티패턴은 03_PRD 14절 참조
