import { useQuery } from "@tanstack/react-query";

import { setupClient, setupKeys } from "@/lib/setup-api";

// The saved workspace for a slug, read once and shared by the shell and the page.
export const useWorkspace = (slug: string) =>
  useQuery({
    queryFn: () => setupClient.get({ slug }),
    queryKey: setupKeys.workspace(slug),
    retry: false,
  });
