import { createFileRoute } from "@tanstack/react-router";

import { CatalogList } from "@/components/sale-loop/catalog-list";

export const Route = createFileRoute("/w/$slug/catalog/")({
  component: Screen,
  staticData: { screen: "catalog" },
});

function Screen() {
  const params = Route.useParams();
  return <CatalogList slug={params.slug} />;
}
