import { createFileRoute } from "@tanstack/react-router";

import { PayPage } from "@/components/pay/pay-page";
import { payClient } from "@/lib/pay-api";

export const Route = createFileRoute("/i/$token")({
  component: PayRoute,
  staticData: { screen: "p-pay" },
});

function PayRoute() {
  const { token } = Route.useParams();
  return <PayPage api={payClient} token={token} />;
}
