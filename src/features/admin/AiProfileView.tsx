import { aiProfileAdmin } from "@/composition.server";
import { PROVIDER_LABEL, PURPOSE_LABEL, sortAiProfiles } from "@/domain/aiProfile";
import { ButtonLink, Card, Chip } from "@/features/ui";
import { AiConnectionTestButton, AiProfileForm, AiProfileToggle } from "./AiProfileForms";

/**
 * AI 프로필 카드 목록 (T6.4, 05_UXUI 5.9): 이름, 유형 배지, 모델, 용도 칩, 상태 점 + [연결 테스트].
 * 키는 "설정됨/없음"만 보인다(값은 Vault에만). 세션을 읽으므로 Suspense 안에서 쓴다. 관리자만 데이터를 본다.
 */
export async function AiProfileView() {
  if (!aiProfileAdmin) {
    return (
      <Card>
        <p className="text-ink-sub">관리자 기능은 서버(Supabase) 연결 후에 열려요. 지금은 체험(로컬) 모드예요.</p>
      </Card>
    );
  }
  const profiles = await aiProfileAdmin.load();
  if (!profiles) {
    return (
      <Card>
        <p className="mb-3 text-ink-sub">관리자만 볼 수 있는 화면이에요. 관리자 계정으로 로그인해 주세요.</p>
        <ButtonLink href="/login?next=/admin/ai-profiles">로그인</ButtonLink>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <details>
          <summary className="min-h-12 cursor-pointer py-3 font-semibold">새 프로필 추가</summary>
          <div className="pt-2">
            <AiProfileForm />
          </div>
        </details>
      </Card>
      <p className="text-caption text-ink-sub">
        같은 용도에서는 우선순위가 작은 프로필부터 쓰고, 실패하면 다음 프로필이 대신해요. 지금 RAG 답변·파이프라인은 서버 환경변수·
        profiles.json 설정을 쓰고 있어요 (여기 목록 연결은 다음 단계).
      </p>
      {profiles.length === 0 ? (
        <Card>
          <p className="text-ink-sub">아직 등록한 AI 프로필이 없어요.</p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {sortAiProfiles(profiles).map((p) => (
            <li key={p.id}>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <h2 className="flex flex-wrap items-center gap-2 font-semibold">
                      <span
                        aria-hidden
                        className={`inline-block size-2.5 rounded-full ${p.enabled ? "bg-xp" : "bg-line"}`}
                      />
                      <span className="break-all">{p.name}</span>
                      <Chip tone={p.providerType === "internal" ? "culture" : "grade"}>{PROVIDER_LABEL[p.providerType]}</Chip>
                      <span className="text-caption font-normal text-ink-sub">{p.enabled ? "사용 중" : "꺼짐"}</span>
                    </h2>
                    <p className="break-all text-caption text-ink-sub">
                      {p.model} · {p.baseUrl}
                    </p>
                    <p className="flex flex-wrap items-center gap-1.5">
                      {p.purposes.map((purpose) => (
                        <Chip key={purpose}>{PURPOSE_LABEL[purpose]}</Chip>
                      ))}
                    </p>
                    <p className="text-caption text-ink-sub">
                      우선순위 {p.priority} · 일일 한도 {p.dailyLimit ?? "없음"} · API 키 {p.hasKey ? "설정됨" : "없음"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-start gap-2">
                    <AiConnectionTestButton id={p.id} name={p.name} />
                    <AiProfileToggle id={p.id} enabled={p.enabled} name={p.name} />
                  </div>
                </div>
                <details className="mt-2">
                  <summary className="min-h-12 cursor-pointer py-3 text-caption">고치기</summary>
                  <AiProfileForm profile={p} />
                </details>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
