import { createFileRoute } from "@tanstack/react-router";

import { DoneStep } from "@/components/onboarding/steps";

export const Route = createFileRoute("/new/done")({
  component: Page,
  staticData: { screen: "done" },
  validateSearch: (search: Record<string, unknown>): { w?: string } => ({
    w: typeof search.w === "string" ? search.w : undefined,
  }),
});

function Page() {
  const { w } = Route.useSearch();
  return <DoneStep slug={w} />;
}
