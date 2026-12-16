import { createFileRoute } from "@tanstack/react-router";

import { ItemEditor } from "@/components/sale-loop/item-editor";

export const Route = createFileRoute("/w/$slug/catalog/$id")({
  component: Screen,
  staticData: { screen: "item" },
});

function Screen() {
  const params = Route.useParams();
  return <ItemEditor id={params.id} slug={params.slug} />;
}
