import { createFileRoute } from "@tanstack/react-router";

import { InvoiceDetail } from "@/components/sale-loop/invoice-detail";

export const Route = createFileRoute("/w/$slug/invoices/$id")({
  component: Screen,
  staticData: { screen: "invoice" },
});

function Screen() {
  const params = Route.useParams();
  return <InvoiceDetail id={params.id} slug={params.slug} />;
}
