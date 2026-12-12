import { notFound } from "next/navigation";
import { contentReader } from "@/composition";
import { SimPlayer } from "@/features/sim/SimPlayer";

export async function generateStaticParams() {
  const scenarios = await contentReader.listScenarios();
  return scenarios.map((s) => ({ scenarioId: s.id }));
}

export default async function SimPage({ params }: PageProps<"/sim/[scenarioId]">) {
  const { scenarioId } = await params;
  const scenario = await contentReader.getScenario(decodeURIComponent(scenarioId));
  if (!scenario) notFound();
  const event = await contentReader.getEvent(scenario.eventId);
  if (!event) notFound();
  return <SimPlayer scenario={scenario} event={event} />;
}
