import { createFileRoute } from "@tanstack/react-router";

import { ApprovePage } from "@/components/pay/approve-page";
import { approveClient } from "@/lib/pay-api";

export const Route = createFileRoute("/a/$token")({
  component: ApproveRoute,
  staticData: { screen: "approve-link" },
});

function ApproveRoute() {
  const { token } = Route.useParams();
  return <ApprovePage api={approveClient} token={token} />;
}
