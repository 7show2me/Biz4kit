import { createFileRoute } from "@tanstack/react-router";

import { WorkspaceStep } from "@/components/onboarding/steps";

export const Route = createFileRoute("/new/")({
  component: Page,
  staticData: { screen: "new" },
  validateSearch: (search: Record<string, unknown>): { w?: string } => ({
    w: typeof search.w === "string" ? search.w : undefined,
  }),
});

function Page() {
  const { w } = Route.useSearch();
  return <WorkspaceStep slug={w} />;
}
