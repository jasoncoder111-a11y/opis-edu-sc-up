import { userRoleAdmin } from "@/composition.server";
import { ROLE_LABEL } from "@/domain/invite";
import { ButtonLink, Card, Chip, formatDate } from "@/features/ui";
import { UserRoleForm } from "./UserRoleForm";

/** 가입한 사용자 목록(이메일 포함)과 역할 변경 (T6.6). 세션을 읽으므로 Suspense 안에서 쓴다. 관리자만 데이터를 본다. */
export async function UserRoleView() {
  if (!userRoleAdmin) {
    return (
      <Card>
        <p className="text-ink-sub">관리자 기능은 서버(Supabase) 연결 후에 열려요. 지금은 체험(로컬) 모드예요.</p>
      </Card>
    );
  }
  const users = await userRoleAdmin.load();
  if (!users) {
    return (
      <Card>
        <p className="mb-3 text-ink-sub">관리자만 볼 수 있는 화면이에요. 관리자 계정으로 로그인해 주세요.</p>
        <ButtonLink href="/login?next=/admin/users">로그인</ButtonLink>
      </Card>
    );
  }

  return (
    <Card>
      <h2 className="mb-1 font-semibold">가입한 사용자 ({users.length})</h2>
      <p className="mb-3 text-caption text-ink-sub">
        바뀐 역할은 그 사람이 다음에 화면을 열 때부터 적용돼요. 관리자는 항상 한 명 이상 남아 있어야 해요.
      </p>
      {users.length === 0 ? (
        <p className="text-ink-sub">아직 가입한 사용자가 없어요.</p>
      ) : (
        <ul className="divide-y divide-line">
          {users.map((u) => {
            const name = u.displayName?.trim() || "이름 없음";
            return (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 space-y-1">
                  <p className="truncate">
                    {name}
                    {u.isMe && <span className="ml-1 text-caption text-ink-sub">(나)</span>}
                  </p>
                  {u.email && <p className="break-all text-caption text-ink-sub">{u.email}</p>}
                  <p className="flex flex-wrap items-center gap-1.5 text-caption text-ink-sub">
                    <Chip>{ROLE_LABEL[u.role]}</Chip>
                    <span>{formatDate(u.createdAt.slice(0, 10))} 가입</span>
                  </p>
                </div>
                <UserRoleForm userId={u.id} role={u.role} name={name} />
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
