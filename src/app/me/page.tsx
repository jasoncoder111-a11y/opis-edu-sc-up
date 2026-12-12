import { MeView } from "@/features/me/MeView";
import { PageTitle } from "@/features/ui";

export const metadata = { title: "나 · OPIS-EDU" };

export default function MePage() {
  return (
    <>
      <PageTitle>나</PageTitle>
      <MeView />
    </>
  );
}
