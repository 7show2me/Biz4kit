import { createFileRoute } from "@tanstack/react-router";

import { Approvals } from "@/components/sale-loop/approvals";

export const Route = createFileRoute("/w/$slug/approvals")({
  component: Screen,
  staticData: { screen: "approvals" },
});

function Screen() {
  const params = Route.useParams();
  return <Approvals slug={params.slug} />;
}
