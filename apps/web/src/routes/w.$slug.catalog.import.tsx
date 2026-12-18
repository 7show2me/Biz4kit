import { createFileRoute } from "@tanstack/react-router";

import { CatalogImport } from "@/components/sale-loop/catalog-import";

export const Route = createFileRoute("/w/$slug/catalog/import")({
  component: Screen,
  staticData: { screen: "catalog" },
});

function Screen() {
  const params = Route.useParams();
  return <CatalogImport slug={params.slug} />;
}
