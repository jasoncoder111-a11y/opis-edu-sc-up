import { contentReader } from "@/composition";
import { HomeView } from "@/features/home/HomeView";

export default async function HomePage() {
  const [events, scenarios] = await Promise.all([contentReader.listEvents(), contentReader.listScenarios()]);
  return <HomeView events={events} scenarios={scenarios} />;
}
