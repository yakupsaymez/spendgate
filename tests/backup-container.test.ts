import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateX25519Identity, identityToRecipient } from "age-encryption";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BACKUP_FILES, decryptBackup } from "../src/db/offsite";
import { LINKED_BODY, REFUSED, sealedTar } from "./tar-fixture";

// AC23C.5 (#130), the decryptBackup path; tests/restore-offsite.test.ts runs the same containers
// through scripts/restore-offsite.sh.
describe("decryptBackup unpacks five plain files only (AC23C.5)", () => {
  const root = mkdtempSync(join(tmpdir(), "backup-container-"));
  const outside = join(root, "outside.txt");
  let identity = "";
  let recipient = "";
  beforeAll(async () => {
    writeFileSync(outside, LINKED_BODY);
    identity = await generateX25519Identity();
    recipient = await identityToRecipient(identity);
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  /** Decrypts `container` into `<fresh folder>/restored`; returns that folder and the outcome. */
  async function unpack(container: Buffer) {
    const file = join(mkdtempSync(join(root, "in-")), "backup.tar.age");
    writeFileSync(file, container);
    const folder = mkdtempSync(join(root, "out-"));
    const error = await decryptBackup(file, identity, join(folder, "restored")).then(
      () => null,
      (err: Error) => err,
    );
    return { folder, error };
  }

  it("opens a container of exactly five plain files", async () => {
    const { folder, error } = await unpack(await sealedTar(recipient));
    expect(error).toBeNull();
    expect(readdirSync(join(folder, "restored")).sort()).toEqual([...BACKUP_FILES].sort());
    expect(readFileSync(join(folder, "restored", "manifest.json"), "utf8")).toBe(LINKED_BODY);
  });

  it.each(REFUSED)("refuses %s and leaves no file", async (_name, message, entries) => {
    const { folder, error } = await unpack(await sealedTar(recipient, entries(outside)));
    expect(error?.message).toMatch(message);
    expect(readdirSync(folder)).toEqual([]);
  });
});
