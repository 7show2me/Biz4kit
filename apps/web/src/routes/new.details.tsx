import { createFileRoute } from "@tanstack/react-router";

import { DetailsStep } from "@/components/onboarding/steps";

export const Route = createFileRoute("/new/details")({
  component: Page,
  staticData: { screen: "details" },
  validateSearch: (search: Record<string, unknown>): { w?: string } => ({
    w: typeof search.w === "string" ? search.w : undefined,
  }),
});

function Page() {
  const { w } = Route.useSearch();
  return <DetailsStep slug={w} />;
}
