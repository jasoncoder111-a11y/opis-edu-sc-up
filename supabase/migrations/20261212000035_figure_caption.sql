-- 그림 캡션·대체 텍스트 초안 (T2.10, 04_TRD 6절 ⑤ "그림 캡션(vision 프로필)", 05_UXUI 7절 "AI 생성 캡션 → 검수")
-- pipeline/caption.py가 게시 전(status <> 'published') 그림에만 쓴다. 게시는 관리자가 /admin/figures에서 보고 한다.
--   ai_caption       : AI가 쓴 짧은 캡션(한 줄). 사람이 쓰는 원래 caption 열과 나눠 AI 생성임을 구분한다
--   ai_description   : (001부터 있던 열) AI가 쓴 대체 텍스트 1~2문장. 학습자 갤러리는 게시·검수된 그림에서만 img alt로 쓴다
--   ai_captioned_at  : 생성 시각. 비어 있으면 아직 캡션을 만들지 않은 그림(파이프라인 체크포인트)
-- 모델·프로필·근거 쪽·프롬프트 버전은 ai_provenance(target_type 'figure', purpose 'vision') 1행에 남긴다.
-- 길이 상한은 pipeline/caption.py CAPTION_MAX·ALT_MAX와 같다(규칙 검사가 먼저 막고, DB가 한 번 더 막는다).
-- RLS·권한: 새 정책 없음. 읽기는 기존 figures 정책(학습자는 게시 사건의 게시 그림만), 쓰기는 관리자(020)·DB 소유자(파이프라인)·service_role(008).

alter table public.figures
  add column ai_caption text check (char_length(ai_caption) between 1 and 60),
  add column ai_captioned_at timestamptz,
  add constraint figures_ai_description_len check (char_length(ai_description) between 1 and 200);

-- 캡션을 아직 만들지 않은 게시 전 그림 찾기용 (파이프라인 대상 조회)
create index figures_uncaptioned_idx on public.figures (event_id) where ai_captioned_at is null;
