import { Card } from "@/features/ui";
import { ReplayFirstRun } from "./ReplayFirstRun";

/** 사용법 단계 (09 G4). 문구는 이 파일 한 곳에 모은다 */
const STEPS: { icon: string; title: string; body: string }[] = [
  { icon: "🏠", title: "오늘의 사건 고르기", body: "홈에서 오늘의 사건이나 이어하기를 눌러요. 사건 탭에서 직접 찾아도 돼요." },
  { icon: "🎛", title: "장면마다 할 일 고르기", body: "장면에는 그 시점에 알 수 있던 정보만 나와요. 나라면 어떻게 할지 하나 골라요." },
  { icon: "💡", title: "실제로는 어땠는지 보기", body: "고르면 해설이 나와요. 왜 그럴듯했는지, 어떤 단서가 있었는지 함께 봐요." },
  { icon: "🃏", title: "도감 카드·배지 모으기", body: "시나리오를 끝내면 도감 카드가 생기고, 짚은 장면에 따라 배지도 받아요." },
  { icon: "💬", title: "궁금하면 묻기", body: "끝낸 뒤 'AI 조사관에게 묻기'로 보고서 내용을 물어볼 수 있어요. ⓘ를 누르면 출처가 보여요." },
  { icon: "📒", title: "다시 풀어 보기", body: "나 › 오답·함정 노트에서 놓친 장면을 다시 풀 수 있어요." },
];

const FAQ: { q: string; a: string }[] = [
  {
    q: "로그인 메일이 안 와요",
    a: "관리자에게 초대받은 메일 주소인지 확인하고, 스팸함도 살펴 주세요. 링크는 한 번만 쓸 수 있어요. 만료됐다면 로그인 화면에서 다시 받아 주세요.",
  },
  { q: "글자를 크게 보고 싶어요", a: "나 › 설정 › 화면에서 글자 크기를 3단계로 바꿀 수 있어요. 이 기기에 저장돼요." },
  {
    q: "사건 내용은 어디서 왔나요?",
    a: "KINS 원전안전운영정보시스템(OPIS)의 공개 보고서예요. 시뮬레이션은 보고서를 바탕으로 재구성해 당시 현장 정보와 다를 수 있어요.",
  },
  {
    q: "AI 답변은 믿어도 되나요?",
    a: "AI 조사관은 보고서 근거만 써서 답하지만 틀릴 수 있어요. 답 아래 근거 쪽을 눌러 원문을 확인하고, 공식 절차서를 우선하세요.",
  },
];

/** 나 › 설정 › 사용법 (09 G4, 05_UXUI 5.10) */
export function UsageGuide() {
  return (
    <div className="space-y-4">
      <Card>
        <h2 className="mb-3 font-semibold">이렇게 배워요</h2>
        <ol className="space-y-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span aria-hidden className="text-2xl leading-none">
                {s.icon}
              </span>
              <span>
                <span className="block font-semibold">
                  {i + 1}. {s.title}
                </span>
                <span className="text-ink-sub">{s.body}</span>
              </span>
            </li>
          ))}
        </ol>
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold">처음 안내</h2>
        <p className="mb-3 text-ink-sub">
          직무 고르기와 3분 체험을 다시 해 볼 수 있어요. 화면별 안내와 홈 &lsquo;처음 5단계&rsquo;도 다시 보여요. 학습 기록은 그대로예요.
        </p>
        <ReplayFirstRun />
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold">자주 묻는 것</h2>
        <div className="divide-y divide-line">
          {FAQ.map((f) => (
            <details key={f.q} className="group py-1">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 font-semibold [&::-webkit-details-marker]:hidden">
                {f.q}
                {/* flex라 기본 펼침 삼각형이 사라져 직접 둔다. 모션 줄이기면 전환 없음 */}
                <span aria-hidden className="shrink-0 text-ink-sub transition-transform group-open:rotate-180 motion-reduce:transition-none">
                  ▾
                </span>
              </summary>
              <p className="pb-3 text-ink-sub">{f.a}</p>
            </details>
          ))}
        </div>
      </Card>
    </div>
  );
}
