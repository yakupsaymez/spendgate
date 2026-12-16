import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { access, mkdir, open, readFile, rename, stat, unlink } from "node:fs/promises";
import { join } from "node:path";

/** Slice 9: content-addressed, read-only store of uploaded files. */
export type BlobStore = {
  /** Stores `bytes` under their SHA-256 once; an identical upload reuses the stored file. */
  put(sha256: string, bytes: Uint8Array): Promise<string>;
  /** The stored bytes, or null when the file is gone. */
  read(storageKey: string): Promise<Uint8Array | null>;
  /** AC12.1 health: the root is a directory this process can list, read and write. */
  probe(): Promise<boolean>;
};

const SHA = /^[0-9a-f]{64}$/;
const KEY = /^[0-9a-f]{2}\/[0-9a-f]{64}$/;

/** `ab/abcd…`: the same derivation the `documents_file_key_derived` CHECK enforces. */
export const storageKeyOf = (sha256: string) => `${sha256.slice(0, 2)}/${sha256}`;

const exists = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );

/**
 * Writes go to `.tmp/` first and are renamed into place (atomic on one file system), so a reader
 * never sees half a file. Files are created 0444 and never rewritten. Nothing is deleted here;
 * only `retention:clean` removes a file no unmarked row points at (ADR-0013 §6, file-retention.ts).
 */
export function createBlobStore(root: string): BlobStore {
  return {
    async put(sha256, bytes) {
      if (!SHA.test(sha256)) throw new Error("invalid sha256");
      const key = storageKeyOf(sha256);
      const target = join(root, key);
      if (await exists(target)) return key;
      const tmpDir = join(root, ".tmp");
      await mkdir(tmpDir, { recursive: true, mode: 0o755 });
      await mkdir(join(root, sha256.slice(0, 2)), { recursive: true, mode: 0o755 });
      const tmp = join(tmpDir, `${sha256}.${randomBytes(8).toString("hex")}`);
      const handle = await open(tmp, "wx", 0o444);
      try {
        await handle.writeFile(bytes);
        await handle.sync();
      } finally {
        await handle.close();
      }
      if (await exists(target)) await unlink(tmp);
      else await rename(tmp, target);
      return key;
    },
    async read(storageKey) {
      if (!KEY.test(storageKey)) throw new Error("invalid storage key");
      try {
        return new Uint8Array(await readFile(join(root, storageKey)));
      } catch (err) {
        if ((err as { code?: string }).code === "ENOENT") return null;
        throw err;
      }
    },
    async probe() {
      try {
        if (!(await stat(root)).isDirectory()) return false;
        await access(root, constants.R_OK | constants.W_OK | constants.X_OK);
        return true;
      } catch {
        return false;
      }
    },
  };
}

/**
 * `FILE_STORAGE_DIR`, else `var/storage/<database name>`: the store follows the database, so
 * spendgate_dev and spendgate_test can never share files (AC6.4).
 */
export function defaultStorageRoot(env: NodeJS.ProcessEnv, databaseUrl: string): string {
  if (env.FILE_STORAGE_DIR) return env.FILE_STORAGE_DIR;
  const name = decodeURIComponent(new URL(databaseUrl).pathname.slice(1));
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error(`unsafe database name: ${name}`);
  return join("var", "storage", name);
}
