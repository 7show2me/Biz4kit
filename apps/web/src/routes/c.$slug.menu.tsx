import { createFileRoute } from "@tanstack/react-router";

import { MenuPage } from "@/components/catalog/menu-page";
import { catalogClient } from "@/lib/catalog-api";

export const Route = createFileRoute("/c/$slug/menu")({
  component: Screen,
  staticData: { screen: "p-catalog" },
});

function Screen() {
  const { slug } = Route.useParams();
  return <MenuPage api={catalogClient} slug={slug} />;
}
