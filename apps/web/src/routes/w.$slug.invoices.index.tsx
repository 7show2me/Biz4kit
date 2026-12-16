import { createFileRoute } from "@tanstack/react-router";

import { InvoicesList } from "@/components/sale-loop/invoices-list";

export const Route = createFileRoute("/w/$slug/invoices/")({
  component: Screen,
  staticData: { screen: "invoices" },
});

function Screen() {
  const params = Route.useParams();
  return <InvoicesList slug={params.slug} />;
}
