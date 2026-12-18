import { DEFAULT_MODULES } from "@/lib/nav";
import type { Modules, Role } from "@/lib/nav";
import type { WorkspaceInfo } from "@/lib/setup-api";

export interface ShellData {
  counts: Record<string, number>;
  managerApprovals: boolean;
  modules: Modules;
  role: Role;
  unreadCount: number;
  user: { email: string; name: string };
  workspace: { logoUrl?: string; name: string; slug: string };
}

const NO_COUNTS: Record<string, number> = {};

// The shell data from the saved workspace (WBS 1.4): name, logo, the member's role and
// the modules the starter kit switched on. Counts and unread stay empty until the
// packages that own them feed the shell.
export function shellDataOf(
  ws: Pick<
    WorkspaceInfo,
    "logoUrl" | "memberName" | "modules" | "name" | "role" | "slug"
  >,
  email = ""
): ShellData {
  return {
    counts: NO_COUNTS,
    managerApprovals: false,
    modules: { ...DEFAULT_MODULES, ...ws.modules },
    role: ws.role,
    unreadCount: 0,
    user: { email, name: ws.memberName },
    workspace: {
      logoUrl: ws.logoUrl ?? undefined,
      name: ws.name,
      slug: ws.slug,
    },
  };
}
