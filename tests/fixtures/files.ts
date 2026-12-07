import { demoPdf, demoPng } from "../../src/db/demo-files";

export { demoPdf, demoPng };

/** JFIF start of image + APP0 header: enough for the signature gate; the title makes it unique. */
export function demoJpeg(title: string): Uint8Array<ArrayBuffer> {
  const head = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00];
  const tail = new TextEncoder().encode(title);
  return Uint8Array.from([...head, ...tail, 0xff, 0xd9]);
}

/** A file of exactly `size` bytes that starts with `head` (padding is spaces). */
export function sized(head: Uint8Array, size: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(size).fill(0x20);
  out.set(head.subarray(0, Math.min(head.length, size)));
  return out;
}

export const asFile = (bytes: Uint8Array<ArrayBuffer>, name: string, type = "application/pdf") =>
  new File([bytes], name, { type });
