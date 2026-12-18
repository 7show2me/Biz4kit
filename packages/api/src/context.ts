import type { Session } from "@Biz4kit/auth";
import type { Database } from "@Biz4kit/db";

/** Where payment proofs and item photos are kept: local disk in dev (apps/server/.data), S3 later (D31). */
export interface FileStore {
  put: (key: string, bytes: Uint8Array, type: string) => Promise<void>;
  get: (key: string) => Promise<{ bytes: Uint8Array; type: string } | null>;
  delete: (key: string) => Promise<void>;
}

export interface Context {
  session: Session | null;
  db: Database;
  files: FileStore;
  /** Web app origin for links in emails (pay page, approve link). Empty → relative paths. */
  webUrl?: string;
}
