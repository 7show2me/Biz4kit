import { Outlet, createFileRoute, useMatches } from "@tanstack/react-router";

import { ErrorLine, Loading } from "@/components/sale-loop/parts";
import { AppShell } from "@/components/shell/app-shell";
import { shellDataOf } from "@/lib/shell-data";
import { useWorkspace } from "@/lib/use-workspace";

export const Route = createFileRoute("/w/$slug")({
  component: WorkspaceLayout,
});

function WorkspaceLayout() {
  const { slug } = Route.useParams();
  const matches = useMatches();
  const ws = useWorkspace(slug);
  // The deepest match that names a screen is the current page.
  let activePage = "dashboard";
  for (const match of matches) {
    if (match.staticData.screen) {
      activePage = match.staticData.screen;
    }
  }
  if (ws.isPending) {
    return <Loading />;
  }
  if (ws.error) {
    return (
      <div className="p-4">
        <ErrorLine error={ws.error} />
      </div>
    );
  }
  const data = shellDataOf(ws.data);
  return (
    <AppShell
      activePage={activePage}
      counts={data.counts}
      managerApprovals={data.managerApprovals}
      modules={data.modules}
      role={data.role}
      unreadCount={data.unreadCount}
      user={data.user}
      workspace={data.workspace}
    >
      <Outlet />
    </AppShell>
  );
}
