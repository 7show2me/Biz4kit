import type { AppRouterClient } from "@Biz4kit/api/routers/index";

import { assetUrl } from "@/lib/catalog";
import { client, serverUrl } from "@/utils/orpc";

// The public catalog page /c/<slug> (no sign-in), typed from the API router.
type Out<F extends (...args: never[]) => Promise<unknown>> = Awaited<
  ReturnType<F>
>;

export type PublicCatalog = Out<AppRouterClient["catalogPublic"]["get"]>;
export type PublicItem = PublicCatalog["items"][number];

export interface CatalogApi {
  get: (input: { slug: string }) => Promise<PublicCatalog>;
}

export const catalogClient: CatalogApi = {
  get: async (input) => {
    const page = await client.catalogPublic.get(input);
    return {
      ...page,
      items: page.items.map((i) => ({
        ...i,
        photos: i.photos.map((p) => assetUrl(p, serverUrl)),
      })),
    };
  },
};
