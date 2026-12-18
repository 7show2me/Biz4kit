import { createFileRoute } from "@tanstack/react-router";

import { PublicCatalogPage } from "@/components/catalog/public-catalog";
import { catalogClient } from "@/lib/catalog-api";

export const Route = createFileRoute("/c/$slug/")({
  component: Screen,
  staticData: { screen: "p-catalog" },
});

function Screen() {
  const { slug } = Route.useParams();
  return <PublicCatalogPage api={catalogClient} slug={slug} />;
}
