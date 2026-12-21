import { createHash } from "node:crypto";
import { Encrypter } from "age-encryption";
import { BACKUP_FILES } from "../src/db/offsite";

// AC23C.5 (#130): backup containers built byte by byte (ustar), so the same link, extra and `../`
// entries reach bsdtar (macOS) and GNU tar (CI, the ops image) alike.
type Entry = { name: string; body?: string; type?: "0" | "1" | "2"; link?: string };

const BLOCK = 512;

function header({ name, body = "", type = "0", link = "" }: Entry): Buffer {
  const h = Buffer.alloc(BLOCK);
  const octal = (value: number, at: number, width: number) =>
    h.write(`${value.toString(8).padStart(width - 1, "0")}\0`, at, "latin1");
  h.write(name, 0, 100, "latin1");
  octal(0o600, 100, 8);
  octal(0, 108, 8);
  octal(0, 116, 8);
  octal(Buffer.byteLength(body), 124, 12);
  octal(0, 136, 12);
  h.write(type, 156, "latin1");
  h.write(link, 157, 100, "latin1");
  h.write("ustar\x0000", 257, "latin1");
  // The checksum is taken with its own field filled with spaces.
  h.fill(" ", 148, 156);
  const sum = h.reduce((total, byte) => total + byte, 0);
  h.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148, "latin1");
  return h;
}

function tarOf(entries: Entry[]): Buffer {
  const parts = entries.flatMap((entry) => {
    const body = Buffer.from(entry.body ?? "");
    return [header(entry), body, Buffer.alloc((BLOCK - (body.length % BLOCK)) % BLOCK)];
  });
  return Buffer.concat([...parts, Buffer.alloc(2 * BLOCK)]);
}

const bodyOf = (name: string) => `${name} body\n`;
/** What the file a symbolic link points at must hold, so that the inner SHA256SUMS verifies. */
export const LINKED_BODY = bodyOf("manifest.json");

/** The five plain entries; `manifestBody` is what `manifest.json` reads as once unpacked. */
function plainEntries(manifestBody = LINKED_BODY): Entry[] {
  const files = BACKUP_FILES.filter((name) => name !== "SHA256SUMS").map((name) => ({
    name,
    body: name === "manifest.json" ? manifestBody : bodyOf(name),
  }));
  const sums = files.map(
    ({ name, body }) => `${createHash("sha256").update(body).digest("hex")}  ${name}\n`,
  );
  return [...files, { name: "SHA256SUMS", body: sums.join("") }];
}

const replaceManifest = (entries: Entry[], entry: Entry) =>
  entries.map((e) => (e.name === "manifest.json" ? entry : e));

const NAMES = /does not hold exactly the five backup files/;
const TYPES = /holds an entry that is not a plain file/;

/**
 * Every refused container: `outside` is an existing file that holds LINKED_BODY. The link cases
 * carry the five right names and sums that verify, so only the entry type can refuse them.
 */
export const REFUSED: [string, RegExp, (outside: string) => Entry[]][] = [
  [
    "a symbolic link entry",
    TYPES,
    (outside) =>
      replaceManifest(plainEntries(), { name: "manifest.json", type: "2", link: outside }),
  ],
  [
    "a hard link entry",
    TYPES,
    () =>
      replaceManifest(plainEntries(bodyOf("db.dump")), {
        name: "manifest.json",
        type: "1",
        link: "db.dump",
      }),
  ],
  ["an extra entry", NAMES, () => [...plainEntries(), { name: "extra.txt", body: "extra\n" }]],
  [
    "a ../ entry",
    NAMES,
    () => replaceManifest(plainEntries(), { name: "../manifest.json", body: LINKED_BODY }),
  ],
];

/** The age container of `entries`; without them, of the five plain files. */
export async function sealedTar(recipient: string, entries = plainEntries()): Promise<Buffer> {
  const enc = new Encrypter();
  enc.addRecipient(recipient);
  return Buffer.from(await enc.encrypt(tarOf(entries)));
}
