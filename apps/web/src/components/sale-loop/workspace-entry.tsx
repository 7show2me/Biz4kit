import { Button } from "@Biz4kit/ui/components/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Store } from "lucide-react";

import { loopClient, loopKeys } from "@/lib/sale-loop-api";

import { ErrorLine, Loading } from "./parts";

// The signed-in user's workspaces. Onboarding (WBS 1.4) is not built, so in dev a
// workspace with no members can be made with one button; it is never shown in production.
export function WorkspaceEntry({ devTools }: { devTools: boolean }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const mine = useQuery({
    queryFn: () => loopClient.workspace.mine(),
    queryKey: loopKeys.workspaces(),
  });
  const createDemo = useMutation({
    mutationFn: () => loopClient.workspace.createDemo({ name: "Demo" }),
    onSuccess: async ({ slug }) => {
      await queryClient.invalidateQueries({ queryKey: loopKeys.workspaces() });
      await navigate({ params: { slug }, to: "/w/$slug" });
    },
  });
  if (mine.isPending) {
    return <Loading />;
  }
  if (mine.error) {
    return <ErrorLine error={mine.error} />;
  }
  return (
    <section aria-label="Workspaces" className="flex flex-col gap-2">
      {mine.data.map((w) => (
        <Button
          key={w.id}
          render={<Link params={{ slug: w.slug }} to="/w/$slug" />}
          variant="outline"
        >
          <Store />
          {w.name}
        </Button>
      ))}
      <Button render={<Link to="/new" />} variant="outline">
        <Store />
        Set up a new business
      </Button>
      {mine.data.length === 0 && devTools ? (
        <>
          <Button
            disabled={createDemo.isPending}
            onClick={() => createDemo.mutate()}
            type="button"
          >
            Create demo workspace
          </Button>
          <p className="text-caption text-muted-foreground">
            Dev only: a quick workspace without onboarding.
          </p>
          {createDemo.error ? <ErrorLine error={createDemo.error} /> : null}
        </>
      ) : null}
    </section>
  );
}
