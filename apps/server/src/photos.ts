import type { FileStore } from "@Biz4kit/api/context";
import { Hono } from "hono";

const SAFE = /^[\w-]+$/u;

// Item photos for the public catalog page. The key holds unguessable ids and only raster images
// are ever stored under it (the API refuses other types); nosniff keeps the browser to that type.
export function catalogPhotos(files: FileStore) {
  const app = new Hono();
  app.get("/files/catalog/:ws/:photo", async (c) => {
    const { ws, photo } = c.req.param();
    if (!(SAFE.test(ws) && SAFE.test(photo))) {
      return c.text("Not found", 404);
    }
    const file = await files.get(`catalog/${ws}/${photo}`);
    if (!file) {
      return c.text("Not found", 404);
    }
    return c.body(file.bytes as Uint8Array<ArrayBuffer>, 200, {
      "Content-Type": file.type,
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "cross-origin",
    });
  });
  return app;
}
