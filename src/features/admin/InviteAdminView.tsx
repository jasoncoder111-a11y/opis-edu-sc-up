import { deleteInvitation, removeDomain } from "@/app/admin/invites/actions";
import { inviteAdmin } from "@/composition.server";
import { inviteStatus, ROLE_LABEL } from "@/domain/invite";
import { ButtonLink, Card, Chip, formatDate } from "@/features/ui";
import { DomainForm, InviteForm } from "./InviteForms";

const smallButton = "min-h-12 shrink-0 rounded-button border border-line px-4 text-caption";

/** 초대·허용 도메인 관리 (T1.7, T6.6). 세션을 읽으므로 Suspense 안에서 쓴다. 관리자만 데이터를 본다. */
export async function InviteAdminView() {
  if (!inviteAdmin) {
    return (
      <Card>
        <p className="text-ink-sub">관리자 기능은 서버(Supabase) 연결 후에 열려요. 지금은 체험(로컬) 모드예요.</p>
      </Card>
    );
  }
  const data = await inviteAdmin.load();
  if (!data) {
    return (
      <Card>
        <p className="mb-3 text-ink-sub">관리자만 볼 수 있는 화면이에요. 관리자 계정으로 로그인해 주세요.</p>
        <ButtonLink href="/login?next=/admin/invites">로그인</ButtonLink>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="mb-1 font-semibold">새 초대</h2>
        <p className="mb-3 text-caption text-ink-sub">
          초대한 분께 로그인 화면에서 이 메일로 로그인 링크를 받으라고 알려 주세요. 처음 로그인하면 계정이 만들어져요.
        </p>
        <InviteForm />
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">초대 목록 ({data.invitations.length})</h2>
        {data.invitations.length === 0 ? (
          <p className="text-ink-sub">아직 초대한 메일이 없어요.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.invitations.map((inv) => {
              const status = inviteStatus(inv.acceptedAt);
              return (
                <li key={inv.email} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0 space-y-1">
                    <p className="truncate">{inv.email}</p>
                    <p className="flex flex-wrap items-center gap-1.5 text-caption text-ink-sub">
                      <Chip tone={status === "수락" ? "xp" : "caution"}>{status}</Chip>
                      <Chip>{ROLE_LABEL[inv.role]}</Chip>
                      <span>{formatDate(inv.createdAt.slice(0, 10))} 초대</span>
                    </p>
                  </div>
                  {status === "대기" && (
                    <form action={deleteInvitation}>
                      <input type="hidden" name="email" value={inv.email} />
                      <button type="submit" className={smallButton} aria-label={`${inv.email} 초대 삭제`}>
                        삭제
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold">허용 메일 도메인</h2>
        <p className="mb-3 text-caption text-ink-sub">
          여기 있는 도메인의 메일은 초대 없이도 학습자로 가입할 수 있어요. 하위 도메인은 따로 추가해야 해요.
        </p>
        {data.domains.length === 0 ? (
          <p className="mb-3 text-ink-sub">허용한 도메인이 없어요. 지금은 초대받은 메일만 가입할 수 있어요.</p>
        ) : (
          <ul className="mb-3 divide-y divide-line">
            {data.domains.map((d) => (
              <li key={d.domain} className="flex items-center justify-between gap-3 py-3">
                <p className="truncate">@{d.domain}</p>
                <form action={removeDomain}>
                  <input type="hidden" name="domain" value={d.domain} />
                  <button type="submit" className={smallButton} aria-label={`${d.domain} 도메인 삭제`}>
                    삭제
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <DomainForm />
      </Card>
    </div>
  );
}
