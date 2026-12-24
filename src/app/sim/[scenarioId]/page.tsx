import { notFound } from "next/navigation";
import { Suspense } from "react";
import { contentReader } from "@/composition";
import { learnerContent, learnerEvents, provenanceReader } from "@/composition.server";
import { toTaggedScenarios } from "@/domain/gamification/badges";
import { ragEventFiles } from "@/features/rag/ragView";
import { SessionMarker } from "@/features/pwa/SessionMarker";
import { SimPlayer } from "@/features/sim/SimPlayer";
import { Card } from "@/features/ui";

export async function generateStaticParams() {
  const scenarios = await contentReader.listScenarios();
  return scenarios.map((s) => ({ scenarioId: s.id }));
}

/** 서버에 사람이 게시한 시나리오 (로그인 세션으로 읽으므로 Suspense 안에서) */
async function PublishedSim({ id }: { id: string }) {
  const scenario = await learnerContent.getScenario(id);
  if (!scenario) notFound();
  const event = await learnerContent.getEvent(scenario.eventId);
  if (!event) notFound();
  const badgeScenarios = toTaggedScenarios(await contentReader.listScenarios());
  // ⓘ 출처: 서버에 게시된 시나리오만 (예시는 null → 패널에 "예시 · 미검수"만)
  const provenance = !scenario.isSample && provenanceReader ? await provenanceReader.forScenario(scenario.id) : null;
  const ragEvents = ragEventFiles(await contentReader.listEvents());
  return (
    <SimPlayer
      scenario={scenario}
      event={event}
      badgeScenarios={badgeScenarios}
      provenance={provenance}
      ragEvents={ragEvents}
    />
  );
}

export default async function SimPage({ params }: PageProps<"/sim/[scenarioId]">) {
  const { scenarioId } = await params;
  const id = decodeURIComponent(scenarioId);
  // 저장소 예시 시나리오는 정적으로 (로컬·E2E 모드 그대로)
  const local = await contentReader.getScenario(id);
  if (local) {
    const event = await learnerEvents.getEvent(local.eventId);
    if (!event) notFound();
    const badgeScenarios = toTaggedScenarios(await contentReader.listScenarios());
    const ragEvents = ragEventFiles(await contentReader.listEvents());
    return (
      <>
        <SimPlayer scenario={local} event={event} badgeScenarios={badgeScenarios} provenance={null} ragEvents={ragEvents} />
        <Suspense fallback={null}>
          <SessionMarker />
        </Suspense>
      </>
    );
  }
  return (
    <Suspense
      fallback={
        <Card>
          <p className="text-ink-sub">시뮬레이션을 불러오는 중…</p>
        </Card>
      }
    >
      <PublishedSim id={id} />
      {/* 오프라인 저장(T3.12) 세션 표시: 서비스 워커가 로그인 세션이 있는 화면만 저장한다 */}
      <SessionMarker />
    </Suspense>
  );
}
