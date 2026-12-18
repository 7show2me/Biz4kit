import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import type { FileStore } from "./context";

/** Upload limits for payment proofs. */
export const MAX_PROOF_BYTES = 5 * 1024 * 1024;
export const proofTypeAllowed = (type: string) =>
  /^image\/[\w.+-]+$/u.test(type) || type === "application/pdf";

/** Item photos: raster images only. SVG can carry script, and photos are served from our own origin. */
export const photoTypeAllowed = (type: string) =>
  ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(type);

const SAFE_KEY = /^[\w-]+(?:\/[\w-]+)*$/u;

/** Files on local disk (dev only; the bytes and a small .type file next to them). */
export function localFileStore(dir: string): FileStore {
  const fileOf = (key: string) => {
    if (!SAFE_KEY.test(key)) {
      throw new Error("FileStore: bad key");
    }
    return path.join(dir, ...key.split("/"));
  };
  return {
    async put(key, bytes, type) {
      const file = fileOf(key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, bytes);
      await writeFile(`${file}.type`, type);
    },
    async get(key) {
      const file = fileOf(key);
      try {
        const [bytes, type] = await Promise.all([
          readFile(file),
          readFile(`${file}.type`, "utf-8"),
        ]);
        return { bytes: new Uint8Array(bytes), type };
      } catch {
        return null;
      }
    },
    async delete(key) {
      const file = fileOf(key);
      await rm(file, { force: true });
      await rm(`${file}.type`, { force: true });
    },
  };
}

/** In memory, for tests. */
export function memoryFileStore(): FileStore {
  const files = new Map<string, { bytes: Uint8Array; type: string }>();
  return {
    put(key, bytes, type) {
      files.set(key, { bytes, type });
      return Promise.resolve();
    },
    get(key) {
      return Promise.resolve(files.get(key) ?? null);
    },
    delete(key) {
      files.delete(key);
      return Promise.resolve();
    },
  };
}
