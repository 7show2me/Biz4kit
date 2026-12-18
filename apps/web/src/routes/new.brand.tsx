import { createFileRoute } from "@tanstack/react-router";

import { BrandStep } from "@/components/onboarding/steps";

export const Route = createFileRoute("/new/brand")({
  component: Page,
  staticData: { screen: "brand" },
  validateSearch: (search: Record<string, unknown>): { w?: string } => ({
    w: typeof search.w === "string" ? search.w : undefined,
  }),
});

function Page() {
  const { w } = Route.useSearch();
  return <BrandStep slug={w} />;
}
