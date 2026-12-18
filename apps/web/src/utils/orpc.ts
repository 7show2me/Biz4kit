import type { AppRouterClient } from "@Biz4kit/api/routers/index";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { ENV } from "../env";

export function createQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        toast.error(`Error: ${error.message}`, {
          action: {
            label: "retry",
            onClick: () => {
              query.invalidate();
            },
          },
        });
      },
    }),
    defaultOptions: { queries: { staleTime: 60 * 1000 } },
  });
}

const link = new RPCLink({
  url: `${ENV.VITE_SERVER_URL.replace(/\/$/u, "")}/rpc`,
  fetch(url, options) {
    return fetch(url, {
      ...options,
      credentials: "include",
    });
  },
});

/** Where the API server is: item photos are served from there. */
export const serverUrl = ENV.VITE_SERVER_URL;

export const client: AppRouterClient = createORPCClient(link);

export const orpc = createTanstackQueryUtils(client);
