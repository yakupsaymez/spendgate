// Slice 24 seal drill: the archive outside the repository (G24.1). The original is only read; the
// drill works on a copy, and the v2.0.0 image gets the drill's own name before docker sees it.
import { createHash } from "node:crypto";
import { copyFileSync, createReadStream, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { V2_IMAGE } from "./names.mjs";

/** docs/archive/ROADMAP-v3.md, G24.1. */
export const BACKUP = "20261207T234923Z";
const IMAGE = "spendgate-v2.0.0-image.tar.gz";
const IMAGE_SHA256 = "197daf0cf1b603ceb5dbb14fc38912ee1780339bc83e628b5082d693efd3fe3e";
const BACKUP_FILES = 7;

async function sha256(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

/** The backup's own SHA256SUMS (7/7) and the image digest; throws on the first thing that differs. */
export async function verifyArchive(folder, imageSha256 = IMAGE_SHA256) {
  const lines = readFileSync(join(folder, BACKUP, "SHA256SUMS"), "utf8")
    .trim()
    .split("\n");
  if (lines.length !== BACKUP_FILES) {
    throw new Error(`SHA256SUMS ${lines.length} satır, ${BACKUP_FILES} beklenir`);
  }
  for (const line of lines) {
    const [, expected, name] = /^([0-9a-f]{64}) [ *]([\w.-]+)$/.exec(line) ?? [];
    if (!name) throw new Error("SHA256SUMS satırı okunamadı");
    if ((await sha256(join(folder, BACKUP, name))) !== expected) {
      throw new Error(`arşiv özeti tutmuyor: ${name}`);
    }
  }
  if ((await sha256(join(folder, IMAGE))) !== imageSha256) {
    throw new Error("arşivdeki v2.0.0 imajının SHA256 özeti G24.1 ile eşleşmiyor");
  }
  return `yedek ${lines.length}/${BACKUP_FILES} OK, imaj özeti OK`;
}

/** Copies the listed files only; the copy is verified like the original. */
export async function copyArchive(archive, places) {
  const names = readFileSync(join(archive, BACKUP, "SHA256SUMS"), "utf8")
    .trim()
    .split("\n")
    .map((line) => line.slice(66));
  mkdirSync(join(places.source, BACKUP), { recursive: true });
  for (const name of ["SHA256SUMS", ...names]) {
    copyFileSync(join(archive, BACKUP, name), join(places.source, BACKUP, name));
  }
  copyFileSync(join(archive, IMAGE), join(places.source, IMAGE));
  await verifyArchive(places.source);
  return { backup: join(places.source, BACKUP), image: join(places.source, IMAGE) };
}

/** The image's config digest: the same in every docker store, unlike the image id (experiment 1). */
export function configDigest(folder) {
  const [image] = JSON.parse(readFileSync(join(folder, "manifest.json"), "utf8"));
  const digest = /^(?:blobs\/sha256\/)?([0-9a-f]{64})(?:\.json)?$/.exec(image.Config)?.[1];
  if (!digest) throw new Error("imaj config özeti okunamadı");
  return digest;
}

/** Renames an unpacked image to the drill's name in both places that hold one. */
export function renameImage(folder) {
  const edit = (name, change) => {
    const file = join(folder, name);
    const value = JSON.parse(readFileSync(file, "utf8"));
    change(value);
    writeFileSync(file, JSON.stringify(value));
  };
  edit("manifest.json", (images) => {
    for (const image of images) image.RepoTags = [V2_IMAGE];
  });
  edit("index.json", (index) => {
    for (const manifest of index.manifests) {
      manifest.annotations = {
        ...manifest.annotations,
        "io.containerd.image.name": `docker.io/library/${V2_IMAGE}`,
        "org.opencontainers.image.ref.name": "v2.0.0",
      };
    }
  });
}
