import { createFileRoute } from "@tanstack/react-router";

import { Today } from "@/components/today";
import { useWorkspace } from "@/lib/use-workspace";

export const Route = createFileRoute("/w/$slug/")({
  component: TodayPage,
  staticData: { screen: "dashboard" },
});

function TodayPage() {
  const { slug } = Route.useParams();
  const ws = useWorkspace(slug);
  // The shell above shows the loading and error states; the role is known once it renders.
  return ws.data ? <Today memberRole={ws.data.role} /> : null;
}
