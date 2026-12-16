import { Button } from "@Biz4kit/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { WorkspaceEntry } from "@/components/sale-loop/workspace-entry";
import { authClient } from "@/lib/auth-client";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/dashboard")({
  component: RouteComponent,
});

async function handlePortal() {
  await authClient.customer.portal();
}

async function handleUpgrade() {
  await authClient.checkout({ slug: "pro" });
}

function RouteComponent() {
  const { session, customerState } = Route.useRouteContext();

  const privateData = useQuery(orpc.privateData.queryOptions());

  const hasProSubscription =
    (customerState?.activeSubscriptions?.length ?? 0) > 0;

  return (
    <div>
      <h1>Dashboard</h1>
      <p>Welcome {session.data?.user.name}</p>
      <WorkspaceEntry devTools={!import.meta.env.PROD} />
      <p>API: {privateData.data?.message}</p>
      <p>Plan: {hasProSubscription ? "Pro" : "Free"}</p>
      {hasProSubscription ? (
        <Button onClick={handlePortal}>Manage Subscription</Button>
      ) : (
        <Button onClick={handleUpgrade}>Upgrade to Pro</Button>
      )}
    </div>
  );
}
